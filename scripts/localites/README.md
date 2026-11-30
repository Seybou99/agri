# Générer src/data/localitesMali.json

Sources : répertoire RGPH5 (INSTAT) pour les noms ; GeoNames (CC BY 4.0, ML.zip) et
OpenStreetMap (ODbL, nœuds `place` du Mali via Overpass) pour les positions.

    pdftotext -layout repertoire.pdf all.txt
    python3 -I parse.py all.txt registry.json
    python3 -I match.py registry.json ML.txt places.json ../../src/data/localitesMali.json
