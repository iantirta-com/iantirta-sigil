import os

from iantirta.karaoke import ClientKaraokeWorker, KaraokeTask


def main():
    api = ClientKaraokeWorker(
        endpoint="http://localhost:8069",
        access_token=os.environ['IANTIRTA_WORKER_API_TOKEN'],
        storage_options={
            'provider': 'hf_dataset',
            'access_token': None,
            'repo_id': None,
        }
    )
    res = api.make_json_request(
        'POST',
        '/json/2/karaoke.karaoke/create',
        {},
    )
    print(res)

if __name__ == "__main__":
    import logging

    from iantirta.telemetry import netsvc
    netsvc.setup_logger(__name__, default_level=logging.DEBUG)

    main()
