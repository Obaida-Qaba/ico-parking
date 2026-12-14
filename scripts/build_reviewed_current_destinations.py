"""Source-specific road approaches for current north and south compounds.

Each match is to a reviewed private road, not to an inferred parking stall.
The schematic labels only identify a side or an end of a field. No global
coordinate transform or connection to a nearby public road is used.
"""
import argparse
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PLANS = {
    'north': ('https://www.icoterminals.com/upload/ico_safety_regulations.pdf',
              5, 'Date not printed', 2340, 2730),
    'south': ('https://www.icoterminals.com/sites/default/files/SIT%20terminalplan%20SIT%2021%2009%202026.pdf',
              1, 'Sep 2026', 3572, 2526),
}

# Positions in PDF points, including repeated callouts. Recheck a changed
# drawing before accepting a possibly reassigned code.
PRINTED = {
    'A1': [[806.9367, 322.1367]], 'A23': [[807.9933, 415.0467]], 'A46': [[800.33, 525.1767]],
    'B1': [[722.9333, 323.8633]], 'B23': [[728.37, 417.4267]], 'B46': [[733.1067, 526.7533]],
    'B': [[778.0433, 162.5267]], 'DRA001': [[891.5167, 255.6767]],
    'DRA002': [[902.9667, 360.15], [865.1433, 472.4767]], 'DRA003': [[751.74, 538.5967]],
    'DRQ': [[146.3533, 483.28], [147.5633, 415.4633]],
    'KA': [[219.4167, 701.6667]], 'KE': [[161.2167, 720.1867]],
    'DFX': [[844.25, 229.7067]], 'EFX': [[792.1933, 229.7067]], 'FFX': [[740.11, 229.7067]],
    'GFX': [[689.1867, 229.7067]], 'HFX': [[653.89, 229.74]], 'DRALD': [[688.2467, 567.3167]],
}

# Reviewed private controls. Hash both the complete node order and geometry.
GEOMETRY = {
    '241869946': '32c7e2bf5c85361086a372bbecb1f5e6976c28460124ff494c363c8b71c72ba9',
    '241869964': '6aed3e73b461d10dda791b2fb8cc9afd60f525c3af759d508afb55f2bd698052',
    '241869970': '384a155110be49f9e76687e761bb3adea209315e4505d16e67e59dea920916e6',
    '241873299': '6295dfca68b7c381a384267199e5f0d1f10989e498e8189c00aab5b6fb93a8c6',
    '746582122': 'fc502bb73fa13a13ba145ba020b86cedfad90a666ac2710a0129b689db00a8a2',
    '746744823': '310aaa2998e1ddbbf1dd53832e0487a5f724a73ba3d01b51ded08714deb46f82',
    '746744862': '5e07bb9995970402a95add4e8f2feecd00854b87fec3c95e5c158859c29cbad7',
    '746744863': 'f9cdb9b728cfdbc761c604e982ca30170204a9bfe19b070f6eb63b8ca42caf43',
    '1349890086': '305ee26a904fd18b7736910fb9e080af6cc5b52a0b48b1e407f0ffd708efaf6f',
    '241878052': 'bbc274d59ff8399f9c0e452e2f9530f7836f869a9a246d07004924529cb68ab0',
    '241878055': 'ffef8f4506a84d41eff646c0df5c5d264dfba4774f611e798b8f2ff4e87f3dd4',
    '241878057': '38eb6278a8e2ac6bcc7bd5925b36ab76f59517b4ba4feb5523dc8b4d5f7b3fb1',
    '241878059': '6b3eac6631f54a725ba1d7575ce8292baf8639d8c3566db5d2c4ac76ba463c31',
    '241878073': 'bd5aeac7b9b294da393d4f95a9067b92cfd7b555f951868a1d02bd0327438cf8',
    '241878076': '1841ac9991c39ac06b8972d3667511a9fd8a952db7a98cd037948af8f6ecb93e',
    '241878113': '20b67dd0bfe6e3568529edd37c4709c3baf4730ce4ecdace35c4e23459187749',
    '241878119': '8c13c650626cf423a21b6d98a320eb3ec88fc5e1331a39b3a797b402b40ed56b',
    '1355514200': 'f04b8a228a825539df535cf4c691f75128b44aa6af08c10f8aea9c7335c166c6',
}

# OFW WMS 1.3.0 frames in EPSG:4326, [south, west, north, east].
# Capture date checked against the OFW_vdc OpnDatum attribute.
FRAMES = {
    'fx': ([51.301, 3.216, 51.308, 3.225], 1612, 2000),
    'ald': ([51.299, 3.2325, 51.3055, 3.241], 1640, 2000),
    'east': ([51.323, 3.215, 51.328, 3.221], 1505, 2000),
    'gate': ([51.3263, 3.215, 51.3291, 3.221], 2000, 1489),
    'west': ([51.3188, 3.207, 51.3245, 3.212], 1100, 2000),
    'pdi': ([51.3189, 3.2077, 51.3199, 3.2099], 2000, 1450),
}


def read(name):
    return json.loads((ROOT / 'public' / name).read_text(encoding='utf-8'))


def build(atlas=None, roads=None):
    maps = {m['id']: m for m in (read('data.json') if atlas is None else atlas)['maps']}
    ways = {w['id']: w for w in (read('roads.json') if roads is None else roads)['ways']}
    for key, expected in PLANS.items():
        m = maps[key]
        if m['historical'] or (m['source'], m['page'], m['date'], m['width'], m['height']) != expected:
            raise ValueError('Current source needs review: ' + key)
    for way_id, digest in GEOMETRY.items():
        w = ways.get(way_id)
        if (not w or w.get('private') is not True or w.get('blocked') or w.get('excludedSegments')
                or w.get('oneway') is not (way_id == '1349890086')):
            raise ValueError('Private approach or boundary access changed: ' + way_id)
        data = json.dumps({'nodes': w['nodes'], 'points': w['points']}, separators=(',', ':'))
        if hashlib.sha256(data.encode()).hexdigest() != digest:
            raise ValueError('Private road alignment changed: ' + way_id)

    out, regions = {}, []

    def approach(region, codes, area, way, segment, arrival, frame, controls, basis, note):
        source = region.split('-')[0]
        m = maps[source]
        w = ways[way]
        start = w['nodes'].index(segment[0])
        if w['nodes'][start:start+2] != segment or not {way, *controls}.issubset(GEOMETRY):
            raise ValueError('Invalid approach control: ' + region)
        if arrival is None:
            # One long, continuous service lane borders the middle of field A.
            lat, lon = [round((a+b)/2, 9) for a, b in zip(*w['points'][start:start+2])]
            anchor = {'roadFraction': .5}
        else:
            lat, lon = w['points'][start+segment.index(arrival)]
            anchor = {'arrivalNode': arrival}
        bbox, width, height = FRAMES[frame]
        if not (bbox[0] < lat < bbox[2] and bbox[1] < lon < bbox[3]):
            raise ValueError('Approach outside reviewed aerial image: ' + region)
        evidence = {'service': 'https://geo.api.vlaanderen.be/ofw/wms', 'layer': 'OFW',
                    'crs': 'EPSG:4326', 'bbox': bbox, 'width': width, 'height': height,
                    'flightDate': '2026-03-05', 'dateLayer': 'OFW_vdc', 'surveyed': False}
        regions.append({'id': region, 'sourceMap': source, 'areaName': area, 'codes': codes,
                        'arrivalLatLon': [lat, lon], 'roadWay': way, 'roadSegment': segment, **anchor,
                        'boundaryWays': controls, 'imageryEvidence': evidence, 'basis': basis})
        for code in codes:
            key = source + ':' + code
            parking, = [p for p in m['parkings'] if p['code'] == code]
            if source == 'north':
                points = [[round(p['y']/3+30, 4), round((2340-p['x'])/3+30, 4)] for p in parking['points']]
            else:
                points = [[round(p['x']/3, 4), round(p['y']/3, 4)] for p in parking['points']]
            if points != PRINTED[code] or key in out:
                raise ValueError('Printed callout changed: ' + key)
            out[key] = {
                'lat': lat, 'lon': lon, 'parking': code, 'name': code + ' · area approach',
                'areaName': area, 'scope': 'parking-group-approach', 'precision': 'area-approach-only',
                'method': 'source-topology-and-2026-orthophoto-area-approach', 'historical': False,
                'individualParkingVerified': False, 'lineExact': False, 'sourceMap': source,
                'supportedMaps': [source], 'sourceUrl': m['source'], 'sourcePage': m['page'],
                'sourceRevision': 'V1.09-2026' if source == 'south' else m['date'],
                'sourcePoint': points[0], 'sourcePoints': points, 'sourcePointUnits': 'original PDF points',
                'sourcePointAtlasPixels': [parking['x'], parking['y']], 'roadWay': way,
                'roadSegment': segment, **anchor, 'region': region, 'basis': basis,
                'areaAccessNote': note, 'imageryEvidence': evidence,
                'labelPosition': {'lat': lat, 'lon': lon, 'precision': 'area-approach-only',
                                  'method': 'shared-area-road-approach', 'scope': 'area-approach-label',
                                  'individualParkingVerified': False, 'basis': basis},
            }

    # The FX strip faces the angled POS banks on the terminal side of the
    # fence. It is separate from the parallel public Margareta van Oostenrijkstraat.
    fx = ('The FX labels face the H to D POS banks. The aerial shows a private strip inside '
          'the fence opposite the angled parking, with two distinct bank crossings. ')
    for codes, area, start, node, detail in [
        (['HFX'], 'FX · MBZ end', '12487521076', '6986702550', 'The bend faces the short bank at the MBZ end.'),
        (['GFX'], 'FX · G side', '6986702550', '2494511761', 'The first bank crossing joins the G/F break.'),
        (['FFX', 'EFX'], 'FX · F/E crossing', '2494511761', '2494511768',
         'The shared approach is the junction of the one-way F/E divider and the fence lane.'),
        (['DFX'], 'FX · D side', '2494511768', '2494511787', 'The D end lies at the bend toward the DE1 and CF1 banks.'),
    ]:
        approach('south-fx-' + codes[0].lower(), codes, area, '746582122', [start, node], node,
                 'fx', ['241873299', '1349890086'], fx + detail,
                 'Private FX approach inside the fence. Follow signs for the final parking.')
    approach('south-ald-quay-area', ['DRALD'], 'ALD quay side', '746744823',
             ['2494477586', '2494477588'], '2494477588', 'ald',
             ['241869946', '241869964', '241869970', '746744862', '746744863'],
             'The ALD band is beyond H1 on the jetty side of FLUX. The last two row ends on the '
             'quay and the transverse lane beside the jetty identify the private quay junction. '
             'The offset jetty road is a landmark only. No link to it is assumed.',
             'ALD quay approach only. Follow site signs for the final parking.')

    east = ['241878052', '241878057', '1355514200', '241878119']
    field = ('The two numbered fields run from the C and BA ladder to the southern bend toward VPC2. '
             'A central divider separates the tapered Kiwiweg side A from warehouse side B. ')
    for code, area, way, segment, node, detail in [
        ('A1', 'A · BA side', '241878057', ['2494559034', '2494559037'], '2494559037',
         'The BA-side approach meets the end of the AA lane.'),
        ('A23', 'A · middle', '241878057', ['12545020806', '2494558952'], None,
         'The midpoint of the continuous inside perimeter road gives access to the middle of A.'),
        ('A46', 'A · south end', '241878052', ['2494559027', '2494558943'], '2494558943',
         'The central divider reaches the southern field end here.'),
        ('B1', 'B · C side', '241878057', ['2494559020', '2494559024'], '2494559020',
         'The cross-lane of the C ladder borders the start of B.'),
        ('B23', 'B · middle', '1355514200', ['2494559016', '2494558964'], '2494558964',
         'The warehouse-side junction reaches the middle of B.'),
        ('B46', 'B · south end', '1355514200', ['12545020823', '2494558940'], '2494558940',
         'The western boundary meets the southern field-end road here.'),
    ]:
        approach('north-numbered-' + code.lower(), [code], area, way, segment, node, 'east', east,
                 field + detail, 'Field approach only. Follow posted row numbers for the final position.')

    approach('north-b-gate-strip', ['B'], 'B · gate side', '241878073',
             ['2494559094', '2494559085'], '2494559085', 'gate', ['241878052', '241878059', '241878119'],
             'The standalone B callout is at the 47 to 65 strip beside CA, north of the ladder. '
             'Its approach is on the interior gate road between CA and the Kiwiweg side.',
             'Private gate-side approach. Check access signs.')
    for code, area, segment, detail in [
        ('DRA001', 'AA boundary', ['2494559037', '12545020804'], 'The AA end of the inside lane faces the outer strip.'),
        ('DRA002', 'Kiwiweg side', ['12545020805', '12545020806'],
         'Both callouts follow the angled Kiwiweg fence. The approach is the inside bend into the long eastern lane.'),
        ('DRA003', 'Southern boundary', ['2494558952', '2494558950'],
         'The inside road turns west along the southern field edge beside the A46 end.'),
    ]:
        approach('north-' + code.lower(), [code], area, '241878057', segment, segment[1],
                 'east', east, field + detail, 'Inside approach only. No gate crossing is confirmed.')
    approach('north-drq-rail-side', ['DRQ'], 'Q · rail side', '241878076',
             ['2494558944', '2494558932'], '2494558944', 'west', ['241878113', '241878055'],
             'Both DRQ callouts lie between the rail corridor and Q, west of Q2 and Q9/Q10. '
             'The P/Q divider meets the paired Q-side lane at the approach, before the Q9/Q10 compound.',
             'Q approach only. Follow signs for DRQ.')
    approach('north-vpc1-pdi-approach', ['KA', 'KE'], 'VPC1 · PDI', '241878055',
             ['2494558929', '2494558928'], '2494558929', 'pdi', ['241878076', '241878113'],
             'KA and KE flank the long VPC1/PDI roof, on the quay and rail sides respectively. '
             'The transverse private road has paired arrows at the rail approach. Both routes end '
             'on the common approach before the tracks. Neither the crossing nor either bay is a target.',
             'Approach before the tracks. Obey railway-crossing signals and follow site directions.')
    return {'version': 1, 'destinations': out, 'regions': regions, 'lineExact': False}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--stdout', action='store_true')
    args = parser.parse_args()
    result = build()
    if args.stdout:
        print(json.dumps(result))
    else:
        path = ROOT / 'scripts/geo/reviewed-current-destinations.json'
        path.parent.mkdir(exist_ok=True)
        path.write_text(json.dumps(result, indent=2), encoding='utf-8')
        print(len(result['destinations']), 'current area approaches')
