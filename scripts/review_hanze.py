"""Additional V1.09-2026 Hanze label and road checks.

The numbered ALD and DRT labels are printed ranges. Each range points to a
common access band. The diagram does not establish a numbered bay or gate.
"""
import hashlib
import json

FRAMES = {
    'service': 'https://geo.api.vlaanderen.be/ofw/wms', 'layer': 'OFW',
    'version': '1.3.0', 'crs': 'EPSG:4326',
    'hanze': {'bboxLatLon': [51.296, 3.241, 51.301, 3.249], 'size': [1200, 1200]},
    'extension': {'bboxLatLon': [51.2934,3.242,51.3004,3.252], 'size': [1600,1790]},
    'west': {'bboxLatLon': [51.288,3.231,51.296,3.243], 'size': [1560,1660]},
    'ald': {'bboxLatLon': [51.302, 3.233, 51.306, 3.24], 'size': [1300, 1185]},
}
# Hash of the ordered OSM nodes AND coordinates in this reviewed snapshot.
GUARDS = {
    '746744790': 'a6f77de9bfe7d5aa04073438aa0c3dd4191cfcf0633a68230ebd2693fdbb8395',
    '746744834': 'ece7c547bc424b21c21abade17ae1dad9f4b638e2a53a11c137cbdef864e1a56',
    '1349890056': '29b13534375893bcabcdcbc23d836480b44b4ea0a4e8d19543491a4bcb0ae0b9',
    '746582115': 'ab5122c60e77cc99c60b260c04110cd7b9f11fae980f7adc5127f81a3de7ca67',
    '746744829': 'bbf97a0ced05a067c50611841b427048502dc0afb98738cda12c4c60d365e84a',
    '505952613': '1c6bcdd2d1e00a48407e0e72f4b0262cf1ae7c044f5c5771a56440da6ded7157',
    '746744795': '7850d5f01b639a8829e674f03f14fe78d5c039355cf4d4da97970947c6608238',
    '746744796': '353966f4961b5af5c2a2c32040969058ef0255574df6e178160c4cc3690fee86',
    '746744823': '9f78efc702f5e4cf09da5cd80a0591f9827c429d22b347123326ec4bc09c5cae',
    '746744826': 'e47c656e48c1374ab695b7c38cd9a02af41152a089b6220d8eabd6185fce6105',
    '746744830': '2705ba09de1aac1b90c59c4c8490940c715adc5e835f567c50d21fd235690027',
    '746744831': '32d4768f32adf18afdc1e4ec600567cc444f4ae78b255321f98c7296e5982eb0',
    '746744833': 'c9c2edd6dc4657a600cbc3a52b119cae4936ae30226603b6020662d3c19995e8',
}
GROUPS = [
    ('DRT 001 - 002', ['DRT001','DRT002'], [1176.48,1922.93], 'Natie 1 boundary',
     '746744796','6988020131','6988020134','746744826',
     'The DRT 001-002 leader ends on the boundary road across from H11 by the Natie 1 building. '
     'The aerial shows the separate long storage field beyond the fence. Use the H11 cross-aisle junction on the building side.'),
    ('DRT 003 - 006', ['DRT003','DRT004','DRT005','DRT006'], [990.74,1971.68], 'H60 boundary',
     '746744796','6988020139','6988001053','505952613',
     'The DRT 003-006 leader follows the narrow corridor outside H60. The two sides of the adjoining yard have separate lanes. '
     'Use the actual bend joining the Natie 1 road and H60 perimeter road on the Hanze side. No crossing to the neighbouring yard.'),
    ('ALD 1 - 7', ['ALD'+str(i) for i in range(1,8)], [1927.55,1687.05], 'ALD quay side',
     '746744823','2494477586','2494477588','241869964',
     'ALD 1-7 is one band at the projecting quay beyond H1 on the waterside of the FLUX field. '
     'The road junction at the end of the H frontage is distinct from the southwest FLUX approach and the cross-pier storage road.'),
    (None, ['H70'], [944.14,1910.4], 'H15 and H60 corner',
     '746744831','6988020156','6988020151','746744830',
     'The H70 leader points to the narrow strip between H15 and H60, not a block beside Natie 1 on the far side of the road. '
     'Use the H15/H60 corner where the road dividing H61 from H15 meets the distributor.'),
]

# The extension is marked on the September plan beyond the H60/71–73
# boundary. The earlier aerial shows earthworks there. End on the existing
# side of that boundary and never project a point into the new plots.
for area, start, node, cross, labels in [
    ('H60 and H71 side','6988020157','6988001032','746744831',[('H80',[835.45,2306.22]),('H81',[777.12,2277.26])]),
    ('H71 and H72 side','6988020161','6988020157','746744833',[('H82',[716.37,2262.24]),('H83',[659.55,2232.4])]),
    ('H72 and H73 side','6988001031','6988020161','746744834',[('H84',[599.55,2195.06]),('H85',[555.99,2171.18])]),
]:
    for code, pixel in labels:
        GROUPS.append((None,[code],pixel,area,'746744790',start,node,cross,
            'The September wedge faces H60 and H71–73 in that order. The earlier aerial shows works. '
            'Use the junction on the established inner perimeter only. No entry to the extension is established.'))

for code, pixel, area, start, node, cross in [
    ('H50',[525.39,1211.34],'H50 and H53 boundary','6988020120','12487520950','746744829'),
    ('H53',[401.18,1023.28],'H50 and H53 boundary','6988020120','12487520950','746744829'),
    ('H54',[807.33,1216.62],'quay 517 corner','12487520950','6988020120','746582115'),
]:
    GROUPS.append((None,[code],pixel,area,'1349890056',start,node,cross,
        'H53 runs beside the H51 ladder to H50. H54 follows the quay from H48. The west bank '
        'aerial shows works behind the perimeter. Use only its existing road on the H45–H48 side.'))

def apply_review(south, roads, destinations):
    if south['date'] != 'Sep 2026' or south['page'] != 1:
        raise ValueError('Recheck Hanze range labels on the new drawing')
    ways = {w['id']: w for w in roads['ways']}
    index = {p['code']: p for p in south['parkings']}
    for ident, digest in GUARDS.items():
        w = ways[ident]
        value = json.dumps([w['nodes'],w['points']],separators=(',',':')).encode()
        if (hashlib.sha256(value).hexdigest()!=digest or w['oneway'] is not False or
                not w.get('private') or w.get('blocked') or w.get('excludedSegments')):
            raise ValueError('Review Hanze road geometry or access: '+ident)
    def junction(ident, other, node):
        a,b = ways[ident],ways[other]
        point = a['points'][a['nodes'].index(node)]
        if point != b['points'][b['nodes'].index(node)]:
            raise ValueError('Hanze junction mismatch: '+node)
        return point
    h61 = destinations['south:H61']
    if (h61['roadSegment'] != ['6988001032','6988020156'] or
            h61['matchModelBounds'] != [218.2,634,250,670] or
            [index['H61']['x'],index['H61']['y']] != [751.82,1959.87]):
        raise ValueError('Recheck the H61 block and access lane')
    h61['matchModelPoint'] = [234.1,652]
    h61['labelPosition']['basis'] = ('Inner part of the former long H61 plot. It faces H16 across the '
        'distributor and sits between H60 and H62. The outer part is H71. Approximate block label only.')
    h61['aerial'] = FRAMES
    for text, codes, pixel, area, ident, start, node, cross, evidence in GROUPS:
        w=ways[ident]
        if abs(w['nodes'].index(start)-w['nodes'].index(node))!=1:
            raise ValueError('Invalid approach segment: '+node)
        lat,lon=junction(ident,cross,node)
        if text=='ALD 1 - 7' and destinations.get('south:DRALD',{}).get('arrivalNode')!=node:
            raise ValueError('Review ALD quay control with DRALD')
        for code in codes:
            p=index[code]
            if (p.get('printedRange')!=text or p['terminal']!='hanze' or
                    p['points']!=[{'x':pixel[0],'y':pixel[1]}] or 'south:'+code in destinations):
                raise ValueError('Hanze callout changed: '+code)
            destinations['south:'+code]={
                'parking':code, 'name':code+' · area approach', 'areaName':area, 'region':'south-hanze-boundary-'+node,
                'lat':lat,'lon':lon,'arrivalNode':node,'roadWay':ident,'roadSegment':[start,node],
                'junctionMatch':{'arrivalNode':node, 'entrySegment':[start,node], 'adjoiningWay':cross},
                'sourceMap':'south','sourcePage':south['page'],'sourceUrl':south['source'],'sourceRevision':'V1.09-2026',
                'sourcePoint':[round(v/3,4) for v in pixel], 'sourcePointAtlasPixels':pixel, 'printedLabel':text or code,
                'supportedMaps':['south'],'scope':'parking-group-approach','method':'source-topology-shared-area-road-approach',
                'historical':False,'precision':'area-approach-only','lineExact':False,'individualParkingVerified':False,
                'labelPosition':{'lat':lat,'lon':lon,'method':'shared-area-road-approach','scope':'area-approach-label'},
                'basis':evidence, 'aerial':FRAMES,
                'areaAccessNote':'Route ends on the perimeter road. Individual positions and current gate access are unconfirmed.'}
