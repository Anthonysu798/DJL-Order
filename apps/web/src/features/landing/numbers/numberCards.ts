// The five numbers on the ring. `mesh` is a 6 by 7 grid of colours, read row by row, that the painter blends.
export type Detail = "slider" | "ring" | "wave" | "cross";
export interface NumberCard {
  readonly key: "commission" | "fee" | "tools" | "languages" | "digits";
  readonly value: string; readonly unit?: string; readonly detail: Detail; readonly numeral: readonly [string, string]; readonly accent: string; readonly glow: string; readonly mesh: string;
}
export const NUMBER_CARDS: readonly NumberCard[] = [
  { key: "commission", value: "0", unit: "%", detail: "slider", numeral: ["#ffd02e", "#fff3c4"], accent: "#ffd02e", glow: "#ffc21a",
    mesh: "312102 2a1c04 251a04 241905 271b04 2d1e03 2d1e03 1b1407 110e09 110e09 1a1307 2a1c04 231905 0c0b0a 0e0c0a 211805 342301 4e3200 201706 1d1506 3c2700 915c00 ba7701 bf7c03 352301 4e3200 a06500 bf7b02 ecae13 ffd454 845400 895700 654000 271b04 c27f04 fff0b0 9e6400 845400 362401 0d0c0a 714800 ffdf77" },
  { key: "fee", value: "$1", detail: "ring", numeral: ["#ffffff", "#ffe9a8"], accent: "#ffffff", glow: "#e8a24a",
    mesh: "bb6216 c66c1a dd8123 ec8f29 bd6517 a24f0f e58926 dd8123 eb8e28 ffd9a0 f9bc6f d57a20 e48826 a34f0f 8a430d cc721c f1952f f0942d cc721c 6e360b 3c1d07 120a05 66310a dd8223 e58926 994b0e 241206 2d1706 bf6618 f0932b e48725 ea8d28 cb711c f29d3b f9bd71 dd8123 b86015 d2771f f29b39 f7b563 e68926 ae5711" },
  { key: "tools", value: "16", detail: "wave", numeral: ["#ffffff", "#c9c6c1"], accent: "#ffd02e", glow: "#b9b6b1",
    mesh: "131312 131211 131212 151413 141313 131312 1b1a19 1d1c1b 141413 0a0a0a 0d0d0d 111110 898682 a5a29d 7a7773 0d0d0d 090808 10100f f2efea bebbb6 54514e 121111 080807 100f0f bab7b2 3c3a37 060606 0b0a0a 131212 282725 504d4a 161615 121111 171716 1a1918 4c4946 3b3937 232220 2e2c2b 201f1e 181717 3e3c3a" },
  { key: "languages", value: "32", detail: "cross", numeral: ["#fff6e0", "#ffb27a"], accent: "#ff8a5a", glow: "#ff8a5a",
    mesh: "6c220e 4b150a 5a1b0c 471409 3e1208 67200d a23615 852b11 da5c2f d85b2e 6c220e 7e2810 6e220e 3c1108 dd5f31 ffb28d ff9b70 ed6b3a 391008 140604 441309 56190b a53715 c24920 48150a 280b06 260b06 421309 9e3414 c54b22 56190b 371008 641f0d ff9d72 ffd3b8 f97542 6f230e 5a1b0c 641f0d cc5127 e16233 b9421b" },
  { key: "digits", value: "4", detail: "ring", numeral: ["#ffd02e", "#ffffff"], accent: "#ffe07a", glow: "#8f8c88",
    mesh: "18181a 151517 131315 131314 141415 161618 161618 101011 0c0c0d 0c0c0d 0f0f11 151517 131314 0a0a0b 0b0b0c 121213 19191b 222225 121213 101012 1c1c1e 3c3c3f 4c4c50 515155 19191b 222225 414145 515155 7d7d83 adadb3 37373a 39393c 2b2b2e 141416 545458 dcdce2 404044 37373a 1a1a1c 0a0a0b 303033 bfbfc5" },
];
