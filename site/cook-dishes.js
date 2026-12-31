/* KinDeals, Kuhinja: the dishes. Written by us in our own words. checked: '' means nobody has tried the recipe yet.
   needs: what has to be bought for ONE person, in the order it is shown (g, ml or pieces; guess, 31 Dec 2026, until a
   person has cooked it). main: without it on offer the dish is not shown at all.
   piece: it is sold whole, so many grams each (guess, 31 Dec 2026: a roasting chicken weighs about 1,5 kg).
   min: not for fewer people, because nobody sells half a chicken.
   photo: who took the picture and the licence. Where each one came from is in cook/SOURCES.txt.
   Which deals fit a need is decided on the PC (tools/cook_rules.mjs). */
(function (root) {
  'use strict';

  var DISHES = [
    {id: 'piscanec', name: 'Pečen piščanec s krompirjem', checked: '', min: 3, photo: 'Michael J. Bennett, CC BY-SA 3.0, prirejeno',
      needs: [{need: 'cel_piscanec', main: true, g: 375, piece: 1500}, {need: 'krompir', main: true, g: 250}],
      home: 'sol, olje, česen',
      steps: ['Pečico segrej na 200 stopinj.', 'Krompir olupi in nareži na kose. Posoli ga in pokapaj z oljem.',
        'Piščanca natri s soljo in oljem, česen daj vanj. Položi ga na krompir.',
        'Peci približno uro in pol. Pečen je, ko iz stegna priteče bister sok in meso ob kosti ni več rožnato.']},
    {id: 'sarma', name: 'Sarma', checked: '', photo: 'Shixart1985, CC BY 2.0, prirejeno',
      needs: [{need: 'zelje_za_sarmo', main: true, g: 250}, {need: 'mleto_meso', main: true, g: 125}, {need: 'riz', g: 25}],
      home: 'čebulo, česen, olje, sol, mleto papriko',
      steps: ['Čebulo nareži in popraži na olju. Zmešaj jo z mesom, rižem, česnom in soljo.',
        'Zeljnim listom odreži debelo žilo. Na vsak list daj žlico mesa in ga zavij, a ne pretesno, ker riž naraste.',
        'Zvitke zloži v lonec, potresi z mleto papriko in zalij z vodo, da jih pokrije.', 'Pokrij in kuhaj na majhnem ognju približno dve uri.']},
    {id: 'pecenice', name: 'Pečenice z zeljem', checked: '', photo: 'Dining Car from Wien, CC BY-SA 2.0, prirejeno',
      needs: [{need: 'pecenice', main: true, g: 125}, {need: 'kislo_zelje', main: true, g: 250}],
      home: 'olje, česen, lovorov list',
      steps: ['Zelje na hitro splakni in odcedi. Cele liste nareži na rezance.',
        'Na olju popraži česen. Dodaj zelje, lovorov list in kozarec vode. Pokrij in kuhaj pol ure.',
        'Pečenice peci v ponvi na malo olja, na srednjem ognju, približno 20 minut in jih obračaj. V sredini ne smejo biti več rožnate.', 'Položi jih na zelje.']},
    {id: 'spageti', name: 'Testenine z mesno omako', checked: '', photo: 'Marcelo Verfe, Pexels',
      needs: [{need: 'mleto_meso', main: true, g: 125}, {need: 'testenine', main: true, g: 100}, {need: 'paradiznik_za_omako', g: 125}],
      home: 'čebulo, česen, olje, sol',
      steps: ['Čebulo nareži in popraži na olju.', 'Dodaj meso in praži, da ni več rožnato.',
        'Dodaj paradižnik, česen, sol in malo vode. Pokrij in kuhaj na majhnem ognju pol ure.', 'Testenine skuhaj, kot piše na zavitku. Nanje daj omako.']},
    {id: 'palacinke', name: 'Palačinke s skuto', checked: '', photo: 'cilfa, CC0',
      needs: [{need: 'skuta', main: true, g: 125}, {need: 'jajca', main: true, pcs: 1}, {need: 'moka', g: 62}, {need: 'mleko', ml: 125}],
      home: 'sladkor, sol, olje',
      steps: ['Zmešaj jajca, mleko, moko in ščepec soli. Pusti stati 15 minut.', 'Na malo olja speci tanke palačinke.',
        'Skuto zmešaj s sladkorjem, za vsako osebo pol žlice.', 'Namaži jo na palačinke in jih zvij.']},
    {id: 'rizota', name: 'Piščančja rižota', checked: '', photo: 'Katrin Gilger, CC BY-SA 2.0, prirejeno',
      needs: [{need: 'piscancje_prsi', main: true, g: 125}, {need: 'riz', main: true, g: 75}, {need: 'zelenjava_za_rizoto', g: 60}],
      home: 'čebulo, olje, sol, jušno kocko',
      steps: ['Čebulo in meso nareži na kocke in popraži na olju.', 'Dodaj riž in ga med mešanjem praži dve minuti.',
        'Jušno kocko raztopi v vreli vodi, za vsako osebo tri decilitre. Juho počasi prilivaj in mešaj, da se riž skuha. Traja približno 20 minut.',
        'Pet minut pred koncem dodaj grah ali drugo zelenjavo, pest na osebo, in posoli.']}
  ];

  /* How a need is called beside its amount. */
  var WORDS = {
    cel_piscanec: 'piščanec', krompir: 'krompir', zelje_za_sarmo: 'zelje za sarmo', mleto_meso: 'mleto meso', riz: 'riž',
    pecenice: 'pečenice', kislo_zelje: 'kislo zelje', testenine: 'testenine', paradiznik_za_omako: 'paradižnik v pločevinki',
    skuta: 'skuta', jajca: 'jajca', moka: 'moka', mleko: 'mleko', piscancje_prsi: 'piščančji file', zelenjava_za_rizoto: 'zamrznjen grah'
  };
  /* The same after "kupi še", where the word changes. */
  var BUY = {moka: 'moko', skuta: 'skuto'};

  root.KinDealsDishes = {dishes: DISHES, words: WORDS, buy: BUY};
  if (typeof module !== 'undefined' && module.exports) module.exports = root.KinDealsDishes;
})(typeof window !== 'undefined' ? window : globalThis);
