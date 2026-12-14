"""Historical Toyota road approaches established from multiple aerial epochs.

The schematic supplies topology and names only. Compare the same ground before
and after the northern tank removal and southern redevelopment. Never project
numbered rows or supply truck, rail or gate clearance from these observations.
"""
from pathlib import Path
import argparse
import hashlib
import json

ROOT = Path(__file__).resolve().parents[1]
SOURCE = 'https://cewez.be/wp-content/uploads/2025/04/Onthaalbrochure-ICO.pdf'
OMW = 'https://geo.api.vlaanderen.be/OMW/wms'
OFW = 'https://geo.api.vlaanderen.be/ofw/wms'
REVIEWED = '2026-12-14'

# Ordered node IDs and coordinates of the private, two-way lanes used below.
ROAD_GUARDS = {
    '241869916': '68e4a345f7fe76766898dd310649b844a4c91784f188bbac3f30d5a9c98ded3a',
    '241869917': '29fd55c80ed84a918813793f2178fd4d887a1addcbbf8d2cc6965178bdd737b9',
    '241869924': 'd78ea5594344052fa5609cbb69d1bca239dac673ca39e21b3d35a23e6c6e7b28',
    '241869926': '82cb1d7d517f5b4b8ea6768adc8025d6ecda21e1ee23767734c95dcdbd6fde3f',
    '241869944': '28e0e09fd38bdf7004e978ac1824cb731e0eed86b93cfe1eaa4dcb5f2245d3a3',
    '241869942': '34ad9fbc62813d89d7a72fde44d8feecbac4131f7cd06ee2bcd8a829eb63cdd7',
    '241869946': '32c7e2bf5c85361086a372bbecb1f5e6976c28460124ff494c363c8b71c72ba9',
    '241869958': '192bb2846910300840173af9424d6d6e6b5b318187f31065eceb3888296270e3',
    '241869962': '604b73b7d4d2731604eb92595ad6f45930613dd283dfef91fea1c324192e52a6',
    '241869964': '6aed3e73b461d10dda791b2fb8cc9afd60f525c3af759d508afb55f2bd698052',
    '746744795': '510fea242c657b9723e4d096b5b42ba086daf3923381dc750a6f8e4213f16a8d',
    '746744823': '310aaa2998e1ddbbf1dd53832e0487a5f724a73ba3d01b51ded08714deb46f82',
    '746744824': 'cc0ed740018c999c0fe05e828de836d46ee0652c8872e4a2ffe0cc503d02e9a9',
    '746744825': '45336c1f34d81da414f06954b41ca4759a86e44a25d0e2b216084b9cb54f1d9b',
    '746744826': '6ed141e3dad6fee9fcda3d03070b4a72277f598344efaace6f3ea2ca13be11c6',
    '746744827': '48c6c5d6a35fc72fa947f972ab67dea59e4c76f4e33521dbc7bda7b6ab94f8dc',
    '746744828': '119aab9a246a78ffa1fd18ce7a26d5a4ec3dca58a4a88db6b28e437a2139c7ff',
    '746744857': '96f746f760f57e7b05cd00ad0a2b111c32d79bf696e9142977002792c9c419a0',
    '746744858': '7cd47acefb4b29c25132e3a19809384d68f9fa96cba4b2b7eb8a74dff2a70025',
    '746744861': '57ca8d46cf5b788b2584322654a510cf597f4cd81c0b2d543a13bfdf1aa1ad34',
    '746744864': '256a2ffa723e8990795330f3885385a76b49936794579b65d5d3ae47c8e71bb3',
    '746744868': '305c394b1822dba534d19d8fd7f0efcb68952e730bebbd618c234d5daee0402b',
    '746744822': 'c5844e6c39b4e3c7a9dc89ead7e5627c81cc9330d92dcb885d13ae332b559694',
    '746744852': '5f0ee480b4971ff4b658769d43c63494ee948fff5588abf1665cc901b35d621e',
}

# Source-index anchors in PDF space. Their purpose is to detect changes to the
# reference inventory, not to determine a GPS position or to locate a glyph.
IJ_ROWS = [539,552,566,580,593,607,620,634,648,661,675,688,701,715,729,742,755]
SOURCE_POINTS = {
    **{f'A{i:02}': [157 if i < 5 else 250, y] for i,y in enumerate([134,148,162,176,134,145,155,165,175],1)},
    'A01PPO': [310,154],
    **{f'H{i:02}': [110 if i < 10 else 165, y] for i,y in enumerate([151,195,240,285,333,379,423,468,498,558,601,644,686,727],1)},
    **{f'{letter}{i:02}': [x,y] for letter,x in [('I',244),('J',325)] for i,y in enumerate(IJ_ROWS,1)},
    'P02': [407,301], 'P03': [480,301], 'P04': [460.5,283.3], 'P05': [480,286],
    **{f'P{i}0': [342+7*(i-1),292] for i in range(1,8)},
    **{f'W{i:02}': [264,227.5+7*(i-1)] for i in range(1,7)},
    'X02': [334,241], 'X04': [323,241], 'X06': [312,241],
}

# Reproducible, independently observed WMS views. No images are distributed.
# Each tuple specifies layer epochs, geographic bounds (lon,lat) and raster size.
VIEWS = {
    'north': ([12,16,19,23,26], [3.234,51.3015,3.2488,51.307],1870,1110),
    'top-field': ([16,26], [3.2352,51.3031,3.2418,51.3058],1960,1280),
    'southern-fields': ([15,26], [3.238,51.2964,3.2488,51.302],1520,1260),
    'railhead': ([16,26], [3.2381,51.29935,3.2418,51.3014],1510,1330),
    'quay': ([], [3.2353,51.2996,3.2409,51.3049],1260,1900),
    'forecourt': ([], [3.2385,51.302,3.2458,51.3058],1960,1640),
    'south-of-rail': ([], [3.2422,51.2975,3.2478,51.3018],1550,1900),
    'western-yard': ([], [3.239,51.2972,3.245,51.3006],1850,1700),
}


def image_request(view):
    epochs, bbox, width, height = VIEWS[view]
    return {'service': OMW if epochs else OFW, 'request': 'GetMap', 'version': '1.1.1',
            'layersCompared': [f'OMWRGB{year}VL' for year in epochs] or ['OFW'],
            'srs': 'EPSG:4326', 'bboxLonLat': bbox, 'styles': '',
            'width': width, 'height': height, 'format': 'image/png'}


def series(letter, start, end):
    return [f'{letter}{i:02}' for i in range(start, end+1)]


# The first two lane controls in each record intersect at the actual approach.
# Contiguous parking strips may be combined only within the stated controls.
GROUPS = [
    dict(id='a-band', name='A storage band', codes=series('A',1,9)+['A01PPO'],
         bounds=[141,127,350,179], views=['north','top-field'],
         node='2494477622', point=[51.3044111,3.2367224],
         lanes=[('241869964','2494477622','2494477640','northern road from the pier around the storage band'),
                ('241869946','2494477622','2494477575','western edge next to the broad H quay strips'),
                ('241869944','2494477575','2494477605','southern lane beside B'),
                ('746744824','2494477605','2494477640','continuation above the office and processing yard')],
         basis='The A band lies east of the broad H01 quay block, above B and above the office. The pier road, western quay fence and office constrain it to the storage band south of the pier road. The parcel north of that road held tanks in 2012 and bare ground in 2016, while the three-part storage band to the south was already present beside H01. The 2019, 2023 and 2026 views retain this band. The western junction serves that band, excluding the later loop and gas facility.',
         note='Historical A area by the pier road. Confirm the current row before entering.'),
    dict(id='broad-quay', name='H01–H05 quay strip', codes=series('H',1,5),
         bounds=[86,128,134,348], views=['north','quay'],
         node='6988020222', point=[51.3028949,3.2366621],
         lanes=[('746744823','2494477588','2494477548','quay access road south from the pier'),
                ('746744864','6988020222','6988020223','transverse access lane between the full-width blocks'),
                ('746744857','2494477548','6988020228','southern continuation as far as the width change')],
         basis='The pier end, five consecutive full-width quay blocks and then a distinct narrowing match the first five H boxes west of the A/B storage fence. The transverse access junction opens into this broad strip from the waterside lane. This connection stays west of the fence. No equivalence to current unpadded H names is assumed.',
         note='Historical wide quay strip. Check current signs for the individual block.'),
    dict(id='narrow-quay', name='H06–H08 quay strip', codes=series('H',6,8),
         bounds=[99,350,133,489], views=['quay','railhead'],
         node='6988020129', point=[51.3006847,3.2388022],
         lanes=[('746744858','6988020129','2494477514','cross-lane by the C11 turbine'),
                ('746744857','6988020228','6988020129','quay lane bends inland along the first narrower block'),
                ('746744822','6988020129','6988020200','two remaining narrow blocks before the railhead')],
         basis='Below five wide quay blocks the western access road bends inland. The three narrower blocks between the bend and railhead match H06–H08 on the quay side of the fence. The cross-lane opposite the C11 turbine enters this strip at its first transverse junction. No individual partition or passage through the gate is claimed.',
         note='Historical narrow quay strip. Check the gate and current signs.'),
    dict(id='railhead', name='H09 railhead approach', codes=['H09'],
         bounds=[99,490,133,506], views=['railhead','western-yard'],
         node='6988020200', point=[51.2996135,3.2396711],
         lanes=[('746744822','6988020207','6988020198','quay connector past the railhead'),
                ('746744852','6988020200','6988020201','start of the railhead approach only')],
         basis='The H09 RAIL callout is at the foot of the narrow H strip, west of the railway loading ramps and immediately above the separate H10 storage yard. Both 2016 and 2026 views show the cross-road at the end of the last narrow block leading toward the track ends. Only its waterside junction is identified, outside the rail compound.',
         note='Historical railhead approach only. No parking bay, rail access or stopping point is confirmed.'),
    dict(id='north-h-yard', name='H10–H11 storage yard', codes=['H10','H11'],
         bounds=[130,534,205,621], views=['southern-fields','western-yard'],
         node='6988020133', point=[51.2991313,3.2410248],
         lanes=[('746744795','6988001048','6988020135','western distributor between heavy cargo and H storage'),
                ('746744825','6988020133','6988020131','cross-lane serving the retained first pair of fields'),
                ('746744826','6988020135','6988020134','southern limit beside the redeveloped yard')],
         basis='The 2015 aerial shows the five original H boxes, including the shortened fifth, between the heavy cargo strip and the fenced I/J field south of the railway. The first pair and the access lane between them persist in 2026. Routing ends at its western junction, separate from the railhead and the changed southern yard.',
         note='Historical H10–H11 yard access. Follow the current site signs.'),
    dict(id='south-h-yard', name='H12–H14 storage yard', codes=series('H',12,14),
         bounds=[130,622,205,735], views=['southern-fields','western-yard'],
         node='6988020138', point=[51.2980117,3.2419342],
         lanes=[('746744795','6988020135','4957702863','western distributor along the southern yard'),
                ('746744827','6988020138','6988020136','cross-road at the southern edge of the service building'),
                ('746744828','6988020141','6988020139','retained lane by the short end block')],
         basis='In 2015 the last three H blocks including the short end block were between the heavy cargo strip and the I/J fence, south of the first two H blocks. The 2026 service building, containers and changed markings prevent identifying old rows. The access road beside that building still meets the longitudinal distributor on the western edge.',
         note='The historical H12–H14 yard has changed. Check the current block with dispatch.'),
    dict(id='ij', name='I/J field', codes=series('I',1,17)+series('J',1,17),
         bounds=[215,530,384,758], views=['southern-fields','south-of-rail'],
         node='2494477513', point=[51.3009022,3.2440152],
         lanes=[('241869942','2494477507','2494477517','northern field lane south of the railway'),
                ('241869924','2494477513','2494477489','central spine entering the paired storage columns'),
                ('241869916','2494477517','2494477507','outer boundary beside the warehouse and western H fence')],
         basis='The paired I/J columns occupy the single fenced vehicle field south of the railway, east of the H yard and immediately west of the Bridgestone warehouse. The 2015 and 2026 views both show a continuous central spine meeting the lane south of the tracks. Its northern junction is the common approach. The painted row count has changed from the old diagram.',
         note='Historical I/J field south of the railway. Confirm gate and crossing access. Rows have changed.'),
    dict(id='wx', name='W/X office forecourt', codes=series('W',1,6)+['X02','X04','X06'],
         bounds=[258,221,340,265], views=['north','forecourt'],
         node='6988020232', point=[51.3035458,3.2406585],
         lanes=[('746744861','6988020214','6988020217','office-side lane turning north around the yard'),
                ('746744868','6988020232','2494477554','truck-side access south toward the Y field'),
                ('746744824','6988020217','2494477640','office-side upper edge south of the A band')],
         basis='The W/X forecourt is below the A band and beside the office, west of the entry booth and north of the truck staging apron. The office footprint, booth and turning lane between the forecourt and staging apron persist in the 2016 and 2026 views. This approach is at the junction on that internal turning lane, distinct from the gate and the employee apron.',
         note='Historical office forecourt. Confirm current access and individual parking with dispatch.'),
    dict(id='p-staging', name='P10–P70 staging apron', codes=[f'P{i}0' for i in range(1,8)],
         bounds=[338,288,388,328], views=['north','forecourt'],
         node='2494477571', point=[51.3035781,3.2437807],
         lanes=[('241869958','2494477563','2494477571','southern staging boundary above Y'),
                ('241869962','2494477571','2494477590','eastern divider beside the F/G field'),
                ('241869926','2494477563','2494477576','western edge beside the truck apron'),
                ('241869964','2494477576','2494477590','northern lane inside the access fence')],
         basis='The seven P staging strips sit between the truck apron and the F/G field, just inside the entry road and directly above Y. The staggered apron and its four bounding lanes are visible on both sides of the 2016–2026 comparison. The arrival is the southeast intersection of the F/G divider and the cross-lane above Y. It does not use a gate or the separate apron east of that divider.',
         note='Historical P staging area above Y. Verify your loading or waiting point with dispatch.'),
    dict(id='p-north', name='P02–P05 north apron', codes=series('P',2,5),
         bounds=[389,277,556,306], views=['north','forecourt'],
         node='2494477590', point=[51.3041032,3.2433562],
         lanes=[('241869962','2494477571','2494477590','northern end of the F/G divider beside the staging apron'),
                ('241869964','2494477590','2494477670','inner northern perimeter toward the curved rail boundary'),
                ('241869917','2494477646','6988020213','F/G interior road adjoining the same north apron')],
         basis='P02/P03 cap the F/G columns, with P04/P05 between them and the Z01 perimeter on the terminal side of the fence. The east side of the entry booth, employee parking pocket, longitudinal divider and first F/G rows identify that northern apron in the 2016 and 2026 aerials. The junction stays inside the terminal. The old point projections north of the fence into the industrial compound remain rejected.',
         note='Historical north apron inside the F/G perimeter. Check current signs and access.'),
]


# Centres read separately inside the retained block edges on OFW. These are
# display estimates only. Never substitute them for a reviewed road approach.
# H09 is the railhead. H12-H14 no longer have a one-to-one physical match.
H_BLOCKS = {
    'broad-quay': ('quay', {
        'H01': [268,355], 'H02': [372,565], 'H03': [473,758],
        'H04': [577,950], 'H05': [675,1139],
    }, 'Five wide quay blocks run from the pier to the point where the access lane bends inland. '
       'The fence separates them from A and B/C. Four transverse lanes divide the five blocks.'),
    'narrow-quay': ('quay', {
        'H06': [815,1330], 'H07': [926,1566], 'H08': [1006,1748],
    }, 'Three narrower fields follow the bend. The cross-road beside the C11 turbine separates H06 '
       'from H07. Their lengths agree with the historical capacity order of 252, 180 and 216 spaces. '
       'The last strip ends beside the railhead.'),
    'north-h-yard': ('western-yard', {
        'H10': [861,417], 'H11': [1011,712],
    }, 'The first two equal-width blocks south of the railway retain the 2015 layout between heavy '
       'cargo and the I/J fence. The transverse access lane divides the pair. Redevelopment begins '
       'below the next lane.'),
}


def add_block_labels(group, region, destinations):
    view, centres, basis = H_BLOCKS[group['id']]
    if list(centres) != group['codes']:
        raise ValueError('Historical H block association changed')
    request = image_request(view)
    west, south, east, north = request['bboxLonLat']
    width, height = request['width'], request['height']
    region['blockEvidence'] = {
        'view': request, 'centresIJ': centres, 'basis': basis,
        'pixelUnits': 'OFW pixels from top left, i right and j down',
        'flightDate': '2026-03-05', 'reviewed': REVIEWED,
        'flightQuery': {
            'version':'1.3.0', 'request':'GetFeatureInfo', 'CRS':'EPSG:4326',
            'bboxLatLon':[south,west,north,east], 'width':width, 'height':height,
            'layers':'OFW', 'queryLayers':'OFW_vdc', 'infoFormat':'application/geo+json',
            'samples':'centresIJ', 'property':'OpnDatum', 'valueAtAllSamples':'5/3/2026', 'featureId':'4',
        },
        'limitation': 'The historical order identifies the visible blocks. Confirm current signs and access on site.',
    }
    for code,(x,y) in centres.items():
        destinations['toyota:'+code]['blockPosition'] = {
            'lat': round(north-y*(north-south)/height, 6), 'lon': round(west+x*(east-west)/width, 6),
            'name': code+' · estimated block', 'precision':'estimated-block', 'scope':'parking-block-label',
            'individualParkingVerified':False, 'routeTarget':False, 'lineExact':False,
        }


def build(atlas=None, roads=None):
    if atlas is None:
        atlas = json.loads((ROOT/'public/data.json').read_text(encoding='utf-8'))
    if roads is None:
        roads = json.loads((ROOT/'public/roads.json').read_text(encoding='utf-8'))
    source_map = next(m for m in atlas['maps'] if m['id']=='toyota')
    if source_map.get('source') != SOURCE or source_map.get('page') != 25 or source_map.get('historical') is not True:
        raise ValueError('Historical Toyota source revision requires review')
    parkings = {p['code']: p for p in source_map['parkings']}
    if {c for c in parkings if c[0] in 'AHIJPWX'} != set(SOURCE_POINTS):
        raise ValueError('Historical Toyota code inventory changed')
    ways = {w['id']: w for w in roads['ways']}
    for ident, expected in ROAD_GUARDS.items():
        w = ways.get(ident)
        if not w or w.get('oneway') is not False or w.get('private') is not True or w.get('blocked') or w.get('excludedSegments'):
            raise ValueError('Reviewed Toyota access, direction or closure changed: '+ident)
        geometry = json.dumps({'nodes': w['nodes'], 'points': w['points']}, separators=(',', ':'))
        if hashlib.sha256(geometry.encode()).hexdigest() != expected:
            raise ValueError('Reviewed Toyota geometry changed: '+ident)

    out, regions = {}, []
    for group in GROUPS:
        lanes = []
        for ident, start, end, role in group['lanes']:
            if ident not in ROAD_GUARDS:
                raise ValueError('Missing Toyota road guard: '+ident)
            nodes = ways[ident]['nodes']
            a, b = nodes.index(start), nodes.index(end)
            step = 1 if b>a else -1
            lanes.append({'way':ident, 'nodes':[nodes[i] for i in range(a,b+step,step)], 'oneway':False, 'role':role})
        node, position = group['node'], group['point']
        for lane in lanes[:2]:
            way = ways[lane['way']]
            if node not in lane['nodes'] or way['points'][way['nodes'].index(node)] != position:
                raise ValueError('Reviewed Toyota junction changed: '+node)
        nodes = lanes[0]['nodes']
        i = min(nodes.index(node), len(nodes)-2)
        segment = nodes[i:i+2]
        bounds = group['bounds']
        area = 'Historical Toyota '+group['name']
        region = 'toyota-historical-'+group['id']+'-road-approach'
        lat,lon = position
        flight = {'service':OFW, 'imageryLayer':'OFW', 'queryLayer':'OFW_vdc',
                  'flightDate':'2026-03-05', 'reportedFlightDate':'5/3/2026', 'featureId':'4',
                  'method':'OFW_vdc GetFeatureInfo OpnDatum at this road junction. The date describes the image, not gate access.',
                  'query':{'version':'1.3.0', 'CRS':'EPSG:4326', 'bboxLatLon':[lat-.0001,lon-.0001,lat+.0001,lon+.0001],
                           'width':500,'height':500,'i':250,'j':250,'infoFormat':'application/geo+json'}}
        limitation = 'Historical area road only. Individual positions, current numbering, permissions and safe stopping places are unverified.'
        regions.append({'id':region, 'areaName':area, 'codes':group['codes'], 'sourceMap':'toyota',
                        'sourcePage':25, 'sourceUrl':SOURCE, 'sourceBounds':bounds,
                        'precision':'area-approach-only', 'individualParkingVerified':False,
                        'arrivalNode':node, 'arrivalLatLon':position, 'boundaryLanes':lanes,
                        'basis':group['basis'], 'boundaryLimitation':limitation,
                        'imageryEvidence':[image_request(view) for view in group['views']],
                        'flightEvidence':flight})
        for code in group['codes']:
            p = parkings[code]
            expected = SOURCE_POINTS[code]
            indexed = [[round(q['x']/3+45,4),round(q['y']/3+90,4)] for q in p['points']]
            if (indexed != [expected] or [p['x'],p['y']] != [p['points'][0]['x'],p['points'][0]['y']]
                    or not (bounds[0]<=expected[0]<=bounds[2] and bounds[1]<=expected[1]<=bounds[3])):
                raise ValueError('Reviewed Toyota source index changed: '+code)
            key = 'toyota:'+code
            if key in out:
                raise ValueError('Duplicate historical Toyota field: '+code)
            out[key] = {
                'lat':lat,'lon':lon,'name':code+' · area approach','parking':code,'region':region,'areaName':area,
                'method':'multi-epoch-source-topology-road-approach','scope':'parking-group-approach',
                'precision':'area-approach-only','lineExact':False,'individualParkingVerified':False,
                'historical':True,'sourceMap':'toyota','supportedMaps':['toyota'],'sourcePage':25,'sourceUrl':SOURCE,
                'sourceRevision':'Historical Cewez page 25 compared with Digitaal Vlaanderen orthophotos',
                'sourcePoint':expected,'sourcePoints':indexed,'sourcePointUnits':'uncropped original PDF points',
                'sourcePointAtlasPixels':[p['x'],p['y']],'sourceBounds':bounds,'sourceBoundsUnits':'uncropped original PDF points',
                'sourceBoundsBasis':'Historical source-index envelope only. No conversion to a geographic polygon.',
                'roadWay':lanes[0]['way'],'roadSegment':segment,'arrivalNode':node,'basis':group['basis'],
                'areaAccessNote':group['note'],'junctionMatch':{'arrivalNode':node,'entrySegment':segment,'adjoiningLane':lanes[1]},
                'mappedArea':{'areaName':area,'boundaryReferences':lanes,'individualParkingVerified':False,'boundaryLimitation':limitation},
                'flightEvidence':flight,
                'labelPosition':{'lat':lat,'lon':lon,'name':code+' · area approach','scope':'area-approach-label',
                                 'method':'shared-area-road-approach','precision':'area-approach-only',
                                 'individualParkingVerified':False,'basis':'Same road junction as the area approach. No individual bay projection.'},
            }
        if group['id'] in H_BLOCKS:
            add_block_labels(group, regions[-1], out)
    if set(out) != {'toyota:'+c for c in SOURCE_POINTS}:
        raise ValueError('Incomplete reviewed historical Toyota inventory')
    return {'version':1,'reviewed':REVIEWED,'sourceUrls':[SOURCE,OMW,OFW],
            'destinations':out,'regions':regions,'roadGuards':ROAD_GUARDS}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--stdout',action='store_true')
    args = parser.parse_args()
    result = build()
    if args.stdout:
        print(json.dumps(result))
    else:
        target = ROOT/'scripts/geo/reviewed-toyota-destinations.json'
        target.parent.mkdir(parents=True,exist_ok=True)
        target.write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
        print(f"{len(result['destinations'])} historical references at {len(result['regions'])} reviewed area road approaches")
