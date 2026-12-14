"""Refresh only the measured private aisles in an existing offline graph."""
import argparse
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'public/roads.json'
PREFIX = 'portway-nissan-'
OLD_GEOMETRY = 'cef7f5e1b1bf2e49a4f6bce563ea360246ad282733776c663e343b48570a2851'


def validate(review):
    imagery = review['imagery']
    if (not review['mustNotConnectToExternalNodes'] or review['publicGateAudit']['connect']
            or review['publicConnectionVerified'] or review['routingScope'] != 'terminal-internal'):
        raise ValueError('Unverified Nissan gate')
    controls = {}
    for control in review['junctionControls']:
        frame = imagery['frames'][control['frame']]
        y0, x0, y1, x1 = frame['bbox']
        x, y = control['photoPixel']
        expected = [round(y1 - (y1 - y0) * y / frame['height'], 10),
                    round(x0 + (x1 - x0) * x / frame['width'], 10)]
        if expected != control['coordinate'] or control['node'] in controls:
            raise ValueError('Nissan aerial control changed: ' + control['node'])
        controls[control['node']] = expected
    if not review['additions'] or len({w['id'] for w in review['additions']}) != len(review['additions']):
        raise ValueError('Missing or duplicated Nissan aisle')
    for lane in review['additions']:
        if (not lane['id'].startswith(PREFIX) or not lane['private'] or
                lane['publicConnectionVerified'] or lane['routingScope'] != 'terminal-internal' or
                len(lane['nodes']) < 2 or any(not n.startswith(PREFIX) or n not in controls for n in lane['nodes']) or
                [controls[n] for n in lane['nodes']] != lane['points']):
            raise ValueError('Unverified Nissan aisle or external connection: ' + lane['id'])


def refresh(data, review):
    validate(review)
    old = [w for w in data['ways'] if w['id'].startswith(PREFIX)]
    rest = [w for w in data['ways'] if not w['id'].startswith(PREFIX)]
    if any(n.startswith(PREFIX) for w in rest for n in w['nodes']):
        raise ValueError('External connection to the Nissan island requires review')
    provenance = {'source': review['sourcePlan']['url'], 'imagery': review['imagery'],
                  'trafficEvidence': review['trafficEvidence'], 'reviewed': review['reviewed'],
                  'surveyed': False}
    new = [{**w, 'blocked': [], 'geometrySource': provenance} for w in review['additions']]
    fingerprint = hashlib.sha256(json.dumps(old, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
    # A refreshed review stamp may change independently of the aisle data.
    stamped = [{**w, 'geometrySource': {**w.get('geometrySource', {}), 'reviewed': review['reviewed']}}
               for w in old]
    if stamped != new and fingerprint != OLD_GEOMETRY:
        raise ValueError('The old Nissan geometry or access conditions changed. Review before replacement.')
    return {**data, 'ways': rest + new,
            'alignmentSource': {**data['alignmentSource'], 'scope': 'North quay correction only.',
                                'nissan': {'name': 'Digitaal Vlaanderen OFW', 'url': review['imagery']['service'],
                                           'flightDate': review['imagery']['flightDate'], 'reviewed': review['reviewed'],
                                           'scope': 'Internal car aisles only. The public gate transfer remains unverified.'}}}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', type=Path, default=SOURCE)
    args = parser.parse_args()
    result = refresh(json.loads(SOURCE.read_text(encoding='utf-8')),
                     json.loads((ROOT / 'scripts/nissan-road-corrections.json').read_text(encoding='utf-8')))
    args.output.write_text(json.dumps(result, separators=(',', ':')), encoding='utf-8')
    print('Refreshed Nissan internal aisles only. Public connection withheld.')
