# /run

## Questions à trancher

- Les Test slices pourraient attendre chaque Subtest avec `wait_ssm("<code>")` au lieu des `wait` fixes des CSL 2.7 (`public/Shaker_CSL/`). L'attente serait plus courte et exacte, et le `wait_ssm` active SSM dans lite sans `--ssm`. Côté lite : l'évènement SSE `ssm` et le champ `emu.ssm` de `/api/state` (cadrage dans amspirit-lite). À trancher dans la spec `/run`.
- Délai d'une Test slice : 15 s par `wait_ssm`, 60 s au minimum, sauf `budgetSeconds` du Test (`lib/run-engine.js`). Les autres Tests tiennent dans ce délai avec un lite `--turbo` ; à vérifier avec un lite à vitesse réelle.
- Révision du CRTC 1 : restaurer le Menu snapshot ne remet pas la révision (1A/1B). Si `BO` est arrêté pendant sa partie 1B (délai, ou annulation sur un lite attaché), les Tests suivants du CRTC 1 tournent en 1B. Faire resélectionner le CRTC par le moteur, ou corriger la restauration dans lite ?

## Améliorations

- Une annulation pendant le démarrage d'un lite lancé n'agit qu'une fois lite prêt, ou à l'expiration du délai de démarrage (30 s par défaut).
- Deux prises du même Menu snapshot (même module, CRTC, lite et disque) diffèrent de quelques octets, la tête du CSL se jouant en temps réel ; sans effet constaté sur les Tests. Un mauvais snapshot, s'il y en avait un, resterait en cache (`cache/menu-snapshots/`) et resservirait sans qu'on le voie : chaque Test du groupe épuiserait son délai sans capture. Pistes : garder une capture d'écran de chaque Menu snapshot, visible depuis la page `/run` ; reprendre le snapshot d'un groupe dont le premier Test ne reçoit aucune capture.
- L'identité d'un lite attaché (`frontend`, `version`, `core` de `/api/ping`) ne nomme pas la langue de sa ROM, contrairement à celle d'un lite lancé (`lib/open-lite.js`) : un lite attaché démarré sans `-l EN` partage les Menu snapshots d'un lite anglais, et les CSL des modules supposent la ROM anglaise. Piste : que `/api/ping` donne la langue de la ROM, et l'ajouter à l'identité.
- `after: ["B9"]` de B2 (`data/tests.json`) vient de la lecture de `SHAKER-B-2.CSL` (B9 repasse le menu en Even), pas du contrôle d'équivalence avec la chaîne (story 39 de `docs/specs/run-tool.md`) ; B9 lui-même n'a pas d'`after`, alors qu'il dépend des bascules `Y`/`X` de B1. À vérifier en comparant B2 et B9 joués seuls à leurs captures dans la chaîne du module.

## Bugs

- Avec le disque publié `public/Shaker_CSL/shaker27.dsk`, A6 et A7 joués seuls depuis un Menu snapshot émettent les codes l'un de l'autre (SHAKE27A inverse leurs listes de codes et ne relit pas la liste après le premier de A5, A6 ou A7 joué) : A6 se bloque sur son délai, et les captures sont classées sous le mauvais Test (`A7_CRTC0_A` montre R6A). Le disque de travail `shaker27_wip.dsk` (non publié, `SHAKER_DSK`) corrige le défaut. Reste à remplacer `shaker27.dsk` quand l'auteur publiera ce disque.
- Un code SHAKER du Test en cours, reçu sur un type de CRTC que ce Test ne déclare pas, est classé `unexpected-code`, et la page affiche « SHAKER code of another Test » (`lib/run-engine.js`, `public/js/run.js`). Exemples : `BCOPY_CRTC0_C2` (01D7), `CE_CRTC0_B` (02CA), `CO_CRTC0_E` (02D9). Le libellé est faux : le code est bien celui du Test qui joue. Un statut distinct est à décider, en lien avec la question des `crtcs` incomplets dans [csl.md](csl.md).
- Un Run interrompu par l'arrêt du serveur garde un rapport `status: running`, sans `endedAt` (`run-report.json`), et la page le liste comme en cours. Au démarrage, le serveur pourrait clore un tel rapport (`failed`, avec « server stopped »).
