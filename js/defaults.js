(() => {
  "use strict";

  const flag = window.LINEUP_DEFAULT_FLAG = "CN";
  function person(first, last, photo) {
    return { first, last, flag, photo, zoom: 1, y: 0 };
  }

  function team(spec, side) {
    const starters = spec.roster.map(([number, first, last], i) => ({
      ...person(first, last, i === 0 ? "keeper" : side + (i % 2 === 1 ? "-player" : "-player2")),
      number, captain: number === spec.captain
    }));
    let offset = 0;
    const rows = spec.counts.map((count, index) => {
      const players = starters.slice(offset, offset + count);
      offset += count;
      return { label: spec.groups[index], players };
    });
    return {
      name: spec.name, short: spec.short, primary: spec.primary, deep: spec.deep, gradientAngle: 180, ink: spec.ink,
      boardColor: "#ececed",
      crest: side + "-crest", coach: person(...spec.coach, side + "-coach"),
      rows, bench: spec.bench.map(([number, first, last], i) => ({ number, first, last, flag, gk: i === 0 }))
    };
  }

  window.LINEUP_DEFAULTS = {
    version: 1,
    labels: { bench: "Substitutes", coach: "Head Coach", captain: "Captain" },
    visual: { texture: 65, shadow: 65, flagWidth: 52, perspective: 80, showCoach: false, showFormation: false },
    timing: { intro: 4.6, group: 4.4, board: 6, transition: 1.24, stagger: 0.23 },
    teams: [
      team({
        name: "Northbank FC", short: "NBF", primary: "#c83225", deep: "#671616", ink: "#b72a20",
        coach: ["Mateo", "Varela"], captain: 8,
        counts: [1, 4, 3, 3], groups: ["Goalkeeper", "Defenders", "Midfielders", "Forwards"],
        roster: [
          [1, "Luca", "Maren"], [2, "Finn", "Mercer"],
          [4, "Elias", "Brant"], [5, "Téo", "Valin"], [3, "Caio", "Reis"],
          [8, "Leon", "Navarro"], [6, "Noah", "Brennan"], [18, "Mika", "Velde"],
          [7, "Isaac", "Vale"], [9, "Nico", "Alves"], [11, "Malo", "Sorel"]
        ],
        bench: [[12,"Felix","Bosch"],[14,"Ari","Dahl"],[15,"Adam","Lane"],[16,"Tom","Briggs"],
          [19,"Jules","Roux"],[20,"Leo","Costa"],[21,"Milo","Ward"],[24,"Ethan","Reid"],[28,"Sean","Bell"]]
      }, "home"),
      team({
        name: "Tidehaven FC", short: "THF", primary: "#225b99", deep: "#102d51", ink: "#194c84",
        coach: ["Adrian", "Pike"], captain: 6,
        counts: [1, 4, 2, 3, 1], groups: ["Goalkeeper", "Defenders", "Midfielders", "Midfielders", "Forwards"],
        roster: [
          [31, "Jonas", "Lind"], [2, "Ellis", "Shaw"],
          [4, "Aron", "Voss"], [24, "Rafael", "Luz"], [3, "Hugo", "Silveira"],
          [16, "Malik", "Diallo"], [6, "Owen", "Rowe"],
          [17, "Enzo", "Riva"], [8, "Iker", "Lago"], [23, "Lewis", "Kerr"],
          [9, "Aiden", "Flynn"]
        ],
        bench: [[13,"Sam","Hale"],[5,"Louis","Clerc"],[7,"Mads","Berg"],[10,"Ryan","Brooks"],
          [14,"Lars","Klein"],[18,"Omar","Keane"],[20,"Marco","Rossi"],[22,"Kai","Evans"],[29,"Marc","Font"]]
      }, "away")
    ]
  };
})();
