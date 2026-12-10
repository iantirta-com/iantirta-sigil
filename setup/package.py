import os
import runpy
from pathlib import Path
import sys
import argparse
import logging
import shutil
from glob import glob


BASE_NS = ...
_logger = ...
run_cmd = ...

DOCKERUSER = """
RUN mkdir /var/lib/sigil && \
    groupadd -g %(group_id)s sigil && \
    useradd -u %(user_id)s -g sigil sigil -d /var/lib/sigil && \
    mkdir /data && \
    chown sigil:sigil /var/lib/sigil /data
USER sigil
""" % {'group_id': os.getgid(), 'user_id': os.getuid()}
ROOTDIR = ...
VERSION = ...
TSEC = ...
TSTAMP = ...
TFULL = ...


def parse_args():
    ap = argparse.ArgumentParser()
    build_dir = "%s-%s-%s" % (ROOTDIR, TSEC, TSTAMP)
    log_levels = {"debug": logging.DEBUG, "info": logging.INFO, "warning": logging.WARNING, "error": logging.ERROR, "critical": logging.CRITICAL}

    ap.add_argument("-b", "--build-dir", default=build_dir, help="build directory (%(default)s)", metavar="DIR")
    ap.add_argument("-p", "--pub", default=None, metavar="DIR", help="publish directory; if omitted, packages are only built (use --no-remove to keep the artifacts)")
    ap.add_argument("--logging", action="store", choices=list(log_levels.keys()), default="info", help="Logging level")
    ap.add_argument("--build-deb", action="store_true")
    ap.add_argument("--build-rpm", action="store_true")
    ap.add_argument("--build-tgz", action="store_true")
    ap.add_argument("--build-win", action="store_true")
    ap.add_argument("--build-iot", action="store_true")

    ap.add_argument("-t", "--test", action="store_true", default=False, help="Test built packages")
    ap.add_argument("-s", "--sign", action="store_true", default=False, help="Sign Debian package / generate Rpm repo")
    ap.add_argument("--no-remove", action="store_true", help="don't remove build dir")
    ap.add_argument("--blacklist", nargs="*", help="Modules to blacklist in package")

    parsed_args = ap.parse_args()
    if parsed_args.sign and not parsed_args.pub:
        ap.error("--sign requires --pub")
    logging.basicConfig(format='%(asctime)s %(levelname)s: %(message)s', datefmt='%Y-%m-%d %I:%M:%S', level=log_levels[parsed_args.logging])
    parsed_args.odoo_dir = ROOTDIR
    return parsed_args


def _prepare_build_dir(args, win32=False, move_addons=True):
    """Copy files to the build directory"""
    _logger.info('Preparing build dir "%s"', args.build_dir)
    cmd = [
        'rsync', '-a', '--delete',
        '--exclude', '.git',
        '--exclude', '*.pyc',
        '--exclude', '*.pyo'
    ]
    if win32 is False:
        cmd += [
            '--exclude', 'setup/win32',
            '--exclude', 'sigil/.odoo/setup/win32'
        ]

    run_cmd(cmd + ['%s/' % args.odoo_dir, args.build_dir])

    # Move the necessary odoo
    shutil.move(
        os.path.join(args.build_dir, 'sigil/.odoo/requirements.txt'),
        os.path.join(args.build_dir, 'requirements.txt')
    )

    if not move_addons:
        return
    for addon_path in glob(os.path.join(args.build_dir, 'addons/*')):
        if args.blacklist is None or os.path.basename(addon_path) not in args.blacklist:
            try:
                shutil.move(addon_path, os.path.join(args.build_dir, 'odoo/addons'))
            except shutil.Error as e:
                _logger.warning("Warning '%s' while moving addon '%s", e, addon_path)
                if addon_path.startswith(args.build_dir) and os.path.isdir(addon_path):
                    _logger.info("Removing '%s'", addon_path)
                    try:
                        shutil.rmtree(addon_path)
                    except shutil.Error as rm_error:
                        _logger.warning("Cannot remove '%s': %s", addon_path, rm_error)


def publish(args, pub_type, extensions):
    """
    Publish builded package (move builded files and generate a symlink to the latests)
        :args: parsed program args
        :pub_type: one of [deb, rpm, src, exe, iot]
        :extensions: list of extensions to publish
        :returns: published files
    """
    def _publish(release):
        build_path = os.path.join(args.build_dir, release)
        filename = release.split(os.path.sep)[-1]
        release_dir = os.path.join(args.pub, pub_type)
        release_path = os.path.join(release_dir, filename)
        os.makedirs(release_dir, exist_ok=True)
        shutil.move(build_path, release_path)

        # Latest/symlink handler
        release_abspath = os.path.abspath(release_path)
        latest_abspath = os.path.join(os.path.dirname(release_abspath), filename.replace(TSTAMP, 'latest'))

        if os.path.exists(latest_abspath):
            os.unlink(latest_abspath)
        os.symlink(release_abspath, latest_abspath)

        return release_path

    published = []
    for extension in extensions:
        release = glob("%s/sigil_*.%s" % (args.build_dir, extension))
        if release:
            published.append(_publish(release[0]))
    return published


def patch_docker_class():
    OriginalDocker = BASE_NS["Docker"]

    class CustomDocker(OriginalDocker):
        def __init__(self, args):
            """
            :param args: argparse parsed arguments
            """
            self.args = args
            self.tag = 'sigil-{}-{}-nightly-tests'.format(BASE_NS["DOCKERVERSION"], self.arch)
            self.container_name = None
            self.exposed_port = None
            docker_templates = {
                'tgz': os.path.join(args.build_dir, 'sigil/.odoo/setup/docker/package.dfsrc'),
                'deb': os.path.join(args.build_dir, 'sigil/.odoo/setup/docker/package.dfdebian'),
                'rpm': os.path.join(args.build_dir, 'sigil/.odoo/setup/docker/package.dffedora'),
                'win': os.path.join(args.build_dir, 'sigil/.odoo/setup/docker/package.dfwine'),
            }
            self.docker_template = Path(docker_templates[self.arch]).read_text(encoding='utf-8').replace('USER odoo', DOCKERUSER)
            self.test_log_file = '/data/src/test-%s.log' % self.arch
            self.docker_dir = Path(self.args.build_dir) / 'docker'
            if not self.docker_dir.exists():
                self.docker_dir.mkdir()
            self.build_image()

        def build_image(self):
            """Build the dockerimage by copying Dockerfile into build_dir/docker"""
            docker_file = self.docker_dir / 'Dockerfile'
            docker_file.write_text(self.docker_template)
            shutil.copy(os.path.join(self.args.build_dir, 'requirements.txt'), self.docker_dir)
            run_cmd(["docker", "build", "--rm=True", "-t", self.tag, "."], chdir=self.docker_dir, timeout=1200).check_returncode()
            shutil.rmtree(self.docker_dir)

        def run(self, *args, user='sigil', **kwargs):
            return super().run(*args, user=user, **kwargs)

    for cls_name in ("DockerTgz", "DockerDeb", "DockerRpm", "DockerWine"):
        if cls_name in BASE_NS:
            BASE_NS[cls_name].__bases__ = (CustomDocker,)

    BASE_NS["Docker"] = CustomDocker


def patch_docker_deb_class():
    OriginalDockerDeb = BASE_NS['DockerDeb']

    class CustomDockerDeb(OriginalDockerDeb):
        def build(self):
            _logger.info('Start building debian package')
            # Generate new debian/changelog
            # - Append timestamp to version for the .dsc to refer the right .tar.gz
            # - Write the date into the email line so SOURCE_DATE_EPOCH is set correctly from it
            changelog = fr"sigil ({VERSION}.{TSTAMP}) stable; urgency=low\n\n  * {VERSION}\n\n -- Sigil Bot <info@iantirta.com>  {TFULL}\n"
            cmds = ["sed -i '1i %s' debian/changelog" % changelog]
            cmds.append('dpkg-buildpackage -rfakeroot -uc -us -tc')
            # As the packages are built in the parent of the buildir, we move them back to build_dir
            cmds.append('mv ../sigil_* ./')
            self.run(' && '.join(cmds), self.args.build_dir, 'sigil-deb-build-%s' % TSTAMP)
            _logger.info('Finished building debian package')

        def start_test(self):
            if not self.args.test:
                return
            _logger.info('Start testing debian package')
            cmds = [
                'service postgresql start',
                '/usr/bin/apt-get update -y',
                f'/usr/bin/apt-get install -y /data/src/sigil_{VERSION}.{TSTAMP}_all.deb',
                'su sigil -s /bin/bash -c "sigil -d mycompany -i base --stop-after-init --test-tags packaging"',
            ]
            self.run(' && '.join(cmds), self.args.build_dir, 'sigil-deb-test-%s' % TSTAMP, user='root', timeout=300)
            _logger.info('Finished testing debian package')

    BASE_NS["DockerDeb"] = CustomDockerDeb


def patch_setup_package():
    BASE_NS["DOCKERUSER"] = DOCKERUSER
    BASE_NS["parse_args"] = parse_args
    BASE_NS["_prepare_build_dir"] = _prepare_build_dir
    BASE_NS["publish"] = publish

    patch_docker_class()
    patch_docker_deb_class()


def populate_global_namespace():
    global BASE_NS, ROOTDIR, VERSION, \
        TSEC, TSTAMP, TFULL, \
        _logger, run_cmd
    pkg_path = Path(__file__).parents[1] / "sigil/.odoo/setup/package.py"

    ns = runpy.run_path(str(pkg_path), run_name="odoo_setup_package")
    BASE_NS = ns["main"].__globals__

    _logger = BASE_NS["_logger"]
    run_cmd = BASE_NS["run_cmd"]

    ROOTDIR = os.path.dirname(os.path.dirname(BASE_NS["ROOTDIR"]))
    BASE_NS["ROOTDIR"] = ROOTDIR

    VERSION = BASE_NS["VERSION"]
    TSEC = BASE_NS["TSEC"]
    TSTAMP = BASE_NS["TSTAMP"]
    TFULL = BASE_NS["TFULL"]

    BASE_NS['nt_service_name'] = "sigil-server-" + BASE_NS["series"].replace('~','-')
    BASE_NS["product_name"] = "Sigil"


if __name__ == "__main__":
    populate_global_namespace()
    patch_setup_package()

    print(BASE_NS)

    args = BASE_NS["parse_args"]()
    if os.path.exists(args.build_dir):
        _logger.error('Build dir "%s" already exists.', args.build_dir)
        sys.exit(1)
    sys.exit(BASE_NS["main"](args))
