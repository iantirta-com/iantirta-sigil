import os
import runpy
from pathlib import Path
import sys

DOCKERUSER = """
RUN mkdir /var/lib/sigil && \
    groupadd -g %(group_id)s sigil && \
    useradd -u %(user_id)s -g sigil sigil -d /var/lib/sigil && \
    mkdir /data && \
    chown sigil:sigil /var/lib/sigil /data
USER sigil
""" % {'group_id': os.getgid(), 'user_id': os.getuid()}

def patch_docker_class(ns):
    ns["DOCKERUSER"] = DOCKERUSER
    ori_docker_class = ns["Docker"]

    class CustomDocker(ori_docker_class):
        def __init__(self, args):
            """
            :param args: argparse parsed arguments
            """
            self.args = args
            self.tag = 'sigil-{}-{}-nightly-tests'.format(ns["DOCKERVERSION"], self.arch)
            self.container_name = None
            self.exposed_port = None
            docker_templates = {
                'tgz': os.path.join(args.build_dir, 'setup/docker/package.dfsrc'),
                'deb': os.path.join(args.build_dir, 'setup/docker/package.dfdebian'),
                'rpm': os.path.join(args.build_dir, 'setup/docker/package.dffedora'),
                'win': os.path.join(args.build_dir, 'setup/docker/package.dfwine'),
            }
            self.docker_template = Path(docker_templates[self.arch]).read_text(encoding='utf-8').replace('USER odoo', DOCKERUSER)
            self.test_log_file = '/data/src/test-%s.log' % self.arch
            self.docker_dir = Path(self.args.build_dir) / 'docker'
            if not self.docker_dir.exists():
                self.docker_dir.mkdir()
            self.build_image()

        def run(self, *args, user='sigil', **kwargs):
            return super().run(*args, user=user, **kwargs)

    ns["Docker"] = CustomDocker
    return ns


def patch_docker_deb_class(ns):
    VERSION = ns["VERSION"]
    TSTAMP = ns["TSTAMP"]
    TFULL = ns["TFULL"]
    ori_docker_deb_class = ns['DockerDeb']

    class CustomDockerDeb(ori_docker_deb_class):
        def build(self):
            ns["_logger"].info('Start building debian package')
            # Generate new debian/changelog
            # - Append timestamp to version for the .dsc to refer the right .tar.gz
            # - Write the date into the email line so SOURCE_DATE_EPOCH is set correctly from it
            changelog = fr"sigil ({VERSION}.{TSTAMP}) stable; urgency=low\n\n  * {VERSION}\n\n -- Sigil Bot <info@iantirta.com>  {TFULL}\n"
            cmds = ["sed -i '1i %s' debian/changelog" % changelog]
            cmds.append('dpkg-buildpackage -rfakeroot -uc -us -tc')
            # As the packages are built in the parent of the buildir, we move them back to build_dir
            cmds.append('mv ../sigil_* ./')
            self.run(' && '.join(cmds), self.args.build_dir, 'sigil-deb-build-%s' % TSTAMP)
            ns["_logger"].info('Finished building debian package')

    ns["DockerDeb"] = CustomDockerDeb
    return ns

def patch_setup_package(ns):
    from pprint import pprint

    ns["ROOTDIR"] = os.path.dirname(ns["ROOTDIR"])
    ns = patch_docker_class(ns)
    ns = patch_docker_deb_class(ns)
    
    pprint(ns)
    return ns


if __name__ == "__main__":
    # runpy.run_path
    pkg_path = Path(__file__).parents[1] / ".odoo/setup/package.py"
    ns = runpy.run_path(str(pkg_path), run_name="odoo_setup_package")

    ns = patch_setup_package(ns)

    args = ns["parse_args"]()
    if os.path.exists(args.build_dir):
        ns["_logger"].error('Build dir "%s" already exists.', args.build_dir)
        sys.exit(1)
    sys.exit(ns["main"](args))
