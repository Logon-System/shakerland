# Comparaison des captures

Comparaison pixel à pixel d'une capture de Run avec sa Reference (`lib/pixel-diff.js`, utilisé par `/run`).

## Améliorations

- Comparer deux émulateurs dont les captures sont décalées verticalement : `amspirit/lite` (768x542) et `cpcse/0.17.0` (768x544) donnent 42 `size mismatch` sur 42 captures communes, donc aucune comparaison de pixels (`lib/pixel-diff.js`, `compareImages` s'arrête dès que les tailles diffèrent). Il faut un décalage vertical, sans mise à l'échelle, et comparer la zone commune. Pour cpcse/0.17.0, le décalage est de 2 lignes : avec lui, et chaque canal ramené au niveau CPC le plus proche, les captures CRETURN des CRTC 2 et 4 de lite 1.19.0 sont identiques au pixel près. Reste à trancher : décalage réglable dans la page, détecté automatiquement, ou déclaré par Arch version.
- Tolérer les teintes propres à chaque émulateur : sur les mêmes captures, le blanc vaut `245,245,245` dans lite et `242,241,244` dans cpcse, et lite a un blanc rosé `255,243,249`. cpcse a aussi des teintes parasites (`243,242,4`, `208,26,0` / `208,27,0`). Le `threshold` pixelmatch (0.1) est une tolérance perceptuelle générale. Piste : ramener chaque canal au niveau CPC le plus proche (0, 128 ou 255, soit les 27 couleurs du CPC) avant de comparer, puis exiger l'égalité.

