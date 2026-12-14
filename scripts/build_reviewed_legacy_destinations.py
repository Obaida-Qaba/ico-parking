"""Approaches to historical *areas* on Cewez pages 23 and 24.

The old plans precede several changes of layout. The 2023 plan is useful
because it still shows both C columns, four E strips and the two old CH/DH
fields. The reviewed roads below approach the surrounding areas only.
Coordinates come from existing junctions, never from the page geometry.
"""
import argparse
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OLD = 'https://cewez.be/wp-content/uploads/2025/04/Onthaalbrochure-ICO.pdf'
INTERMEDIATE = 'https://www.icoterminals.com/sites/default/files/2023-11/Zuidelijk%20insteekdok%20Zeebrugge.pdf'
MARCH = 'https://www.icoterminals.com/sites/default/files/SIT%20Terminalplan%20maart%202026.pdf'
SOUTH = 'https://www.icoterminals.com/sites/default/files/SIT%20terminalplan%20SIT%2021%2009%202026.pdf'
OFW = 'https://geo.api.vlaanderen.be/ofw/wms'
REVIEWED_PDFS = {
    OLD: '768cfa2d76e918f13b01d9120b38dee18641bfb4654127b721c9b97bb30f1e54',
    INTERMEDIATE: '17f0f1120f203e78ed83503b155c956b5a26368dc3770acd55d7825e1103c1f1',
    MARCH: '0ed1bcf95c8e3df6bd84216b9e29d47e9d0b33e79cca31aaa6184041b2ebbe5d',
    SOUTH: '9dd3aa9480ea8f557ca964afeca14204380f3b2697edbba006b55547834a25b4',
}
# Independent Flanders OFW GetMap review frames, WMS 1.1.1 EPSG:4326.
# No Google imagery, visit or live road-authorisation claim.
FRAMES = {
    'east': ([3.2180, 51.3010, 3.2265, 51.3090], 1300, 1950),
    'vpc': ([3.217, 51.3057, 3.2237, 51.3100], 1660, 1700),
    'outer': ([3.2110, 51.3049, 3.2185, 51.3125], 1200, 1950),
    'basin': ([3.239, 51.2929, 3.244, 51.2959], 1300, 1250),
    'h-i': ([3.2250, 51.3002, 3.2300, 51.3035], 1650, 1750),
}
# Ordered node/coordinate fingerprints. All are private roads.
ROAD_GUARDS = {
    '241873302': ('2f386ef2e1604a69701e66c0c443bdd0ce444d5b308d2e4e60b5d73ca7fb9966', False),
    '241873299': ('6295dfca68b7c381a384267199e5f0d1f10989e498e8189c00aab5b6fb93a8c6', False),
    '241873296': ('bde7de71a05f192432eb581ded67960b6a7f857f2903b75932d91b3bf68bd241', False),
    '931027303': ('e259f16fa4337012e68fde71036a146afec73fdbaf406387c253ef2f743b1d2a', False),
    '746582074': ('f798d853555e5dea33cb469ce5bdd419b420cdc1d12caa7275f8a5889e319a2e', False),
    '746582122': ('fc502bb73fa13a13ba145ba020b86cedfad90a666ac2710a0129b689db00a8a2', False),
    '746582117': ('d650222c3df776bfdbbd3afa655a5dd9571cbaf03a1c73e2c3a3e4e2c536dd0c', False),
    '1349890082': ('71d852a9c38b8497db90968aa495c08e128a2c9553a6f3f66cf2e69ee1c75f51', True),
    '746582118': ('5a33f8f623fdd9ba7493e190246d5348ede64749c38e39058e72bce692de311a', False),
    '746582119': ('e7c9788ea4056cfe672dbb7eb9b0756744809f28bbd7a7d10f88abbd7a7700c8', False),
    '1349890081': ('f92535f400c403dd25088292f87b52fcfd4c1dbc91d722a62f2ab1357f76375e', False),
    '746744820': ('c43ea5ac9b238efcbd38e45cee74611127fbc8abb79b298993c892fe5ce60c65', False),
    '746744822': ('c5844e6c39b4e3c7a9dc89ead7e5627c81cc9330d92dcb885d13ae332b559694', False),
    '392480112': ('a9666be5cb68932453cf347ff025f755d8dad3c4848a9857eb1b6a1cc7208b2d', False),
    '241873267': ('bfbadabcb9b853ede9acf2c473420e5c9012ea12b3ed0524a0615b25ff035a37', False),
    '562258752': ('e58fefd71357708ba13c4d6003801e58800549d5995308c893d057e60dea3897', False),
    '746582127': ('c4c164b655376864418a3e705331e95b55729326f6b52034c59c852bc1366e92', False),
}
# Controls in the September drawing, in atlas pixels. These codes identify
# surrounding landmarks. They are NOT current aliases for historical codes.
CONTROLS = {
    'DB1': (2515.59, 1118.22), 'EB1': (2366.62, 1115.47), 'FB1': (2222.73, 1115.34),
    'EC1': (2298.23, 1024.15), 'ED1': (2380.91, 934.1), 'FD1': (2220.44, 967.78),
    'EE1': (2300.96, 843.94), 'GE2': (2039.48, 836.57), 'GD1': (2052.68, 967.59),
    'CD1': (2718.5, 907.42), 'CD2': (2769.51, 907.42), 'DD1': (2485.8, 905.16),
    'BWH': (3217.71, 510.91), 'CH1': (2717.36, 508.67),
    'HH6': (548.95, 1592.07), 'HH7': (550.14, 1445.95),
    'HA1': (1913.68, 1206.96), 'HB1': (1913.71, 1115.34),
    'IA1': (1756.67, 1227.12), 'IB1': (1760.39, 1141.07),
}
# Each record identifies one real junction from both incident roads.
# Old positions and repeated glyphs are read independently from the reviewed
# raster transcription and checked against the public catalogue.
GROUPS = [
    ('EC2 EC3', 'E yard by EB1', 'east', '241873302', '2494511781', '2494511799', '241873296',
     'Both historical plans put EC2/3 between EB1 and ED, against the DC edge. The new combined EC1 field meets the E/D cross-road at the EB1 corner.'),
    ('FC1 FC2 FC3', 'F yard by FB1', 'east', '241873302', '2494511781', '2494511769', '241873299',
     'The three old FC strips face FB1 between EC and GC in both early drawings. The new combined EC1 field meets the F/G spine at the FB1 corner.'),
    ('ED2 ED3 ED4', 'E yard by the processing centre', 'east', '241873296', '6986702583', '6986702540', '746582117',
     'The four old ED strips lie between EE and EC along the cross-road between EE and ED by the old VPC/DLT area. The 2023 plan retains ED2-4 opposite DD1. The roof-side road ends on that same cross-road.'),
    ('FD2 FD3 FD4', 'F yard by GD1', 'east', '241873299', '11393709899', '2494511766', '746582074',
     'The old FD band lies opposite GD between FC and FE. The 2023 and later plans already show redevelopment within FD. The outer F/G spine meets the G-side divider beside this band.'),
    ('EE2 EE3 EE4', 'E yard by POS', 'east', '931027303', '12487521003', '2494511782', '241873296',
     'The old EE bank touches POS and the processing forecourt. The 2023 plan retains all four rows. The merged EE1 area abuts the two roads at the forecourt-side turbine.'),
    ('FE1 FE2 FE3 FE4', 'F yard by POS', 'east', '931027303', '2494511770', '2494511763', '241873299',
     'The old FE bank meets POS at the break between chevron groups. The same four rows are visible in 2023, between GE and EE. The F/G spine meets the apron there.'),
    ('GE3 GE4', 'G yard by POS', 'east', '931027303', '2494511763', '6987015338', '746582122',
     'The historical GE rows adjoin the end of POS at the warehouse side of the F/G spine. The two later drawings retain GE1/2 by the ZOUT warehouse. The curved POS perimeter and apron roads meet beside the turbine on this side.'),
    ('DB4', 'D yard by the quay', 'east', '241873296', '2494511799', '2494511813', '392480112',
     'The old DB4 block touches DA1 opposite DC1, between CB1 and EB1 at quay 509. Its DA-side access road meets the E/D divider at this junction. The current drawing uses DB1 in the area.'),
    ('TES CLT1 CLT2', 'Processing forecourt', 'vpc', '746582117', '6986702539', '6986702536', '1349890082',
     'TES faces the processing forecourt and CLT1/2 flank the end of the blue LOODS roof toward the B column. The rail fan, roof and transverse road by CD1 locate the shared forecourt corner.'),
    ('PRE', 'Processing area by the quay', 'vpc', '1349890081', '12431454000', '2494511854', '1349890082',
     'PRE occupies the old band between the quayside face of the blue LOODS roof and CC1. The transverse road at the CD1 end of the roof meets this same side of the service area.'),
    ('DLT', 'Processing area by the E yard', 'vpc', '746582118', '2494511822', '6986702544', '746582119',
     'Both DLT labels are on the E-facing side of the LOODS and PRE blocks, above DC1. This is the end of the roof adjoining DD1. The route reaches the outer roof corner where its transverse and side roads meet.'),
    ('BWH BDA', 'H field perimeter', 'outer', '241873267', '12487520988', '2494511819', '392480112',
     'BWH is the quay cap before the 504 jetty. Three BDA glyphs trace the outer boundary beside AH/BH and its continuation past the staff road. The shared approach is the bend where the outer perimeter meets the staff road, not any individual strip.'),
    ('CH1 DH1', 'Rail-side storage corridor', 'outer', '241873267', '2494511830', '12487520977', '562258752',
     'The old CH1 and DH1 pair is beyond the staff road beside the rail fan. The 2023 drawing still shows that pair, with a separate boundary at DH1. The 2026 drawing has a longer CH band. Only its northern distributor junction east of Koffieweg is used, with no onward gate or access across the old boundary inferred.'),
    ('H69', 'Hanze basin corner', 'basin', '746744822', '6988020110', '6988020118', '746744820',
     'The old H69 is on the quay at the basin bend beside H25, opposite HH6 and next to H24. The 2023 plan retains H25 and H24 but labels the quay differently. The road follows the bend at the end of the west bank by the current HH6/HH7 area. It is unrelated to H65 by the gate.'),
    ('BDR', 'H/I junction by Natie 3', 'h-i', '241873302', '2494511762', '2494511753', '746582127',
     'Page 23 prints BDR in the cross-road between HB1 and IB1, continuing between HA1 and IA1 toward the quay. The September plan and aerial show the junction at the Natie 3 warehouse corner. No onward route through the warehouse or across the quay is inferred. Current BDR is at a different perimeter near AH/BH.'),
]

# Later plans withdrew some truck parking numbers. Other markings are on
# the fence. Neither the coloured fill nor a nearby paved lane proves a
# signed truck arrival. These are explicit gaps in the per-reference audit.
GAPS = {
    'TP4': 'The old truck strip between the AG/BG and AF/BF rows on the quay side is unnumbered on later plans. Signed truck access is unconfirmed.',
    'TP5': 'The old drawing labels two truck strips, AH/BH and BE/BD. The March 2026 plan retains only the E/D reference and September omits the number. Confirm the current truck assignment.',
    'TP8': 'The old truck strip between EE and ED by the old VPC/DLT area is unnumbered on later plans. Signed truck access is unconfirmed.',
    'TP9': 'The March 2026 plan labels the POS-side truck strip. The September plan omits that number. The current truck entrance and permitted stopping point are unconfirmed.',
    'TP10': 'The old truck strip near REFTER HA between IOS and POS is no longer numbered. No current signed truck arrival is confirmed.',
    **{code: 'The label lies on the boundary beside the POS area. Neither the outside road nor the internal perimeter confirms a signed arrival for this code.'
       for code in ('DFX', 'EFX', 'FFX', 'GFX', 'HFX')},
}


def match_fx_corridor(atlas, destinations):
    """Require the same sequence and adjacent POS banks on two independent plans.

    The mapped road is on the terminal side of the fence. Callouts on the
    older drawing alone would not establish a safe side of that boundary.
    """
    plans = {m['id']: m for m in atlas['maps']}
    old = plans['bastenaken']
    if old['source'] != OLD or old['page'] != 23 or not old['historical']:
        raise ValueError('Bastenaken FX source changed')
    markers = {key: {p['code']: [[pt['x'], pt['y']] for pt in p['points']] for p in plans[key]['parkings']}
               for key in ('bastenaken','south')}
    if (markers['bastenaken']['POS'] != [[620,1250],[620,1085],[620,830]] or
            markers['south']['POS'] != [[2229.92,754.28],[2457.08,754.78],[2028.81,755.23]]):
        raise ValueError('Review the three POS markings beside FX')
    old_points = read('scripts/bastenaken-source-points.json')['points']
    for code, pixel, arrival in [
            ('HFX',[537,1264],'6986702550'), ('GFX',[520,1162],'2494511761'),
            ('FFX',[520,1021],'2494511768'), ('EFX',[520,878],'2494511768'),
            ('DFX',[520,731],'2494511787')]:
        current = destinations['south:'+code]
        point = [round(pixel[0]/3+45,4), round(pixel[1]/3+90,4)]
        if (markers['bastenaken'][code] != [pixel] or old_points[code] != [point]
                or current['roadWay'] != '746582122' or current['arrivalNode'] != arrival
                or current['precision'] != 'area-approach-only' or 'bastenaken:'+code in destinations):
            raise ValueError('Review historical POS-side approach for '+code)
        basis = ('Page 23 and the September South plan show H, G, F, E, D in that order along the '
                 'same fence facing three POS labels, from the refectory end towards the quay gate. '
                 + current['basis'])
        destinations['bastenaken:'+code] = {
            **current, 'name':code+' · older plan · area approach', 'historical':True,
            'sourceMap':'bastenaken','supportedMaps':['bastenaken'],'sourceUrl':OLD,
            'sourcePage':23,'sourceRevision':'Cewez historical plan, undated',
            'sourcePoint':point,'sourcePoints':[point],'sourcePointAtlasPixels':pixel,
            'sourcePointUnits':'uncropped original PDF points','comparisonSources':[SOUTH],
            'basis':basis, 'labelPosition':{**current['labelPosition'],'basis':basis},
            'areaAccessNote':'Older plan. Private road inside the POS perimeter. Confirm current access. No truck arrival verified.'}


def read(name):
    return json.loads((ROOT / name).read_text(encoding='utf-8'))


def build(atlas=None, roads=None):
    atlas = read('public/data.json') if atlas is None else atlas
    roads = read('public/roads.json') if roads is None else roads
    ways = {w['id']: w for w in roads['ways']}
    for ident, (digest, oneway) in ROAD_GUARDS.items():
        w = ways.get(ident)
        if not w or w.get('private') is not True or w.get('oneway') is not oneway:
            raise ValueError('Historical approach access or direction changed: ' + ident)
        geometry = json.dumps({'nodes': w['nodes'], 'points': w['points']}, separators=(',', ':'))
        if hashlib.sha256(geometry.encode()).hexdigest() != digest or w.get('blocked') or w.get('excludedSegments'):
            raise ValueError('Historical approach road moved or closed: ' + ident)
    maps = {m['id']: m for m in atlas['maps']}
    index = {k: {p['code']: p for p in m['parkings']} for k, m in maps.items()}
    for key, page in [('south', 1), ('bastenaken', 23), ('hanze', 24)]:
        m = maps[key]
        if m['source'] != (SOUTH if page == 1 else OLD) or m['page'] != page or m['historical'] != (page != 1):
            raise ValueError('Historical comparison drawing changed: ' + key)
    for code, point in CONTROLS.items():
        if [(p['x'], p['y']) for p in index['south'][code]['points']] != [point]:
            raise ValueError('South comparison landmark changed: ' + code)
    legacy = {key: read('scripts/' + key + '-source-points.json')['points'] for key in ['bastenaken', 'hanze']}
    out, regions = {}, []
    for group, area, frame, ident, start, node, cross, evidence in GROUPS:
        key = 'hanze' if frame == 'basin' else 'bastenaken'
        road, branch = ways[ident], ways[cross]
        i = road['nodes'].index(node)
        point = road['points'][i]
        step = i - road['nodes'].index(start)
        if (step not in ([1] if road['oneway'] else [-1, 1]) or branch['points'][branch['nodes'].index(node)] != point
                or ident not in ROAD_GUARDS or cross not in ROAD_GUARDS):
            raise ValueError('Shared road junction changed: ' + node)
        bbox, width, height = FRAMES[frame]
        if not (bbox[0] < point[1] < bbox[2] and bbox[1] < point[0] < bbox[3]):
            raise ValueError('Junction outside aerial review frame: ' + node)
        region = key + '-historical-area-' + node
        comparison = {'historical': OLD, 'intermediate': INTERMEDIATE, 'current': SOUTH,
                      'aerial': {'service': OFW, 'layers': 'OFW', 'version': '1.1.1', 'srs': 'EPSG:4326',
                                 'bboxLonLat': bbox, 'width': width, 'height': height}}
        limitation = 'Historical area approach only. The present code, individual bay, exact line and operating access are unverified.'
        junction = {'arrivalNode': node, 'entrySegment': [start, node], 'arrivalWay': ident, 'adjoiningWay': cross}
        regions.append({'id': region, 'sourceMap': key, 'sourcePage': maps[key]['page'], 'sourceUrl': OLD,
                        'areaName': area, 'codes': group.split(), 'arrivalNode': node, 'arrivalLatLon': point,
                        'precision': 'area-approach-only', 'individualParkingVerified': False, 'historical': True,
                        'junctionMatch': junction, 'controls': comparison, 'basis': evidence, 'limitation': limitation})
        for code in group.split():
            parking = index[key][code]
            source = [[round(p['x']/3+45, 4), round(p['y']/3+90, 4)] for p in parking['points']]
            if source != legacy[key][code] or (code in index['south'] and code not in {'BWH', 'CH1', 'BDR'}):
                raise ValueError('Historical code changed or overlaps a current name: ' + code)
            name = code + ' · older plan · area approach'
            out[key + ':' + code] = {
                'parking': code, 'name': name, 'areaName': area, 'region': region, 'historical': True,
                'lat': point[0], 'lon': point[1], 'roadWay': ident, 'roadSegment': [start, node],
                'arrivalNode': node, 'junctionMatch': junction, 'method': 'source-topology-shared-area-road-approach',
                'scope': 'parking-group-approach', 'precision': 'area-approach-only',
                'individualParkingVerified': False, 'lineExact': False,
                'sourceMap': key, 'supportedMaps': [key], 'sourcePage': maps[key]['page'], 'sourceUrl': OLD,
                'sourceRevision': 'Cewez historical plan, undated', 'sourcePoint': source[0], 'sourcePoints': source,
                'sourcePointUnits': 'uncropped original PDF points', 'sourcePointAtlasPixels': [parking['x'], parking['y']],
                'basis': evidence + ' ' + limitation,
                'areaAccessNote': ('Older plan near Natie 3. Current BDR is in a different area. Confirm with dispatch.'
                                   if code == 'BDR' else 'Older plan. Route ends near ' + area + '. Confirm the current code and access with dispatch.'),
                'mappedArea': {'areaName': area, 'individualParkingVerified': False, 'boundaryLimitation': limitation},
                'labelPosition': {'lat': point[0], 'lon': point[1], 'name': name, 'individualParkingVerified': False,
                                  'method': 'shared-area-road-approach', 'precision': 'area-approach-only',
                                  'scope': 'area-approach-label', 'basis': 'Same historical area road junction. No bay placement.'},
            }
    gaps = [{'sourceMap': 'bastenaken', 'sourcePage': 23, 'code': code, 'reason': reason,
             'sourcePoints': legacy['bastenaken'][code], 'sourceUnits': 'uncropped original PDF points',
             'comparisonSources': [MARCH, SOUTH], 'status': 'source-position-only', 'geographicMatchVerified': False}
            for code, reason in GAPS.items()]
    return {'version': 1, 'sourceUrls': [OLD, INTERMEDIATE, MARCH, SOUTH, OFW], 'sourcePdfSHA256': REVIEWED_PDFS,
            'destinations': out, 'regions': regions, 'unresolved': gaps}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--stdout', action='store_true')
    args = parser.parse_args()
    result = build()
    if args.stdout:
        print(json.dumps(result))
    else:
        target = ROOT / 'scripts/geo/reviewed-legacy-destinations.json'
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(result, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
        print(len(result['destinations']), 'historical codes with area road approaches only')
