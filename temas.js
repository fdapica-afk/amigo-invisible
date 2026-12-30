/* Diseños de las páginas que recibe la familia (amigo.html, cuestionario.html y votar.html).
   emo: dibujo del título · formas y cols: lo que cae al celebrar · css: colores (los de los tres primeros están en cada página) */
var TEMAS_PAG = {
  navidad:  { emo:'✨', formas:['✦','✧','★','❄'], cols:['#e5c07b','#ffffff','#f3dfae'] },
  reyes:    { emo:'👑', formas:['★','✦','✧'], cols:['#ffd666','#ffffff','#e9b44c'] },
  invierno: { emo:'❄️', formas:['❄','❅','✦','❆'], cols:['#5fd3b0','#e6f6ff','#9b7fd1','#ffffff'] },
  papanoel: { emo:'🎅', formas:['❄','★','❅','✦'], cols:['#ffffff','#f4c95d','#ffd9d2'],
    css:'--bg:#6d1220;--cab:#a3202f;--cab2:#7a1524;--acento:#f4c95d;--claro:#fff0d0;--papel:#fff8f3;--tinta:#4a0f18;--sub:#f3cfc8;--borde:#c0392b;--nombre:#a3202f;--ok:#2f7d4f' },
  bosque:   { emo:'🎄', formas:['★','❄','✦','❅'], cols:['#e8b84b','#ffffff','#8fd0a5'],
    css:'--bg:#0f3324;--cab:#1f6b3f;--cab2:#17452f;--acento:#e8b84b;--claro:#f6e7b0;--papel:#f7faf2;--tinta:#12301f;--sub:#c3dccb;--borde:#2f7d4f;--nombre:#1f6b3f;--ok:#2f7d4f' },
  muneco:   { emo:'⛄', formas:['❄','❅','❆','•'], cols:['#ffffff','#d5e8f5','#ffb066'],
    css:'--bg:#1d5077;--cab:#1d5f8f;--cab2:#174766;--acento:#ffb066;--claro:#ffffff;--papel:#f6fbff;--tinta:#123a57;--sub:#d5e8f5;--borde:#ffb066;--nombre:#1d5f8f;--ok:#2a7f74' },
  dulces:   { emo:'🍬', formas:['●','✦','♥','❅'], cols:['#ff9fc4','#ffffff','#9fe3d0','#ffd98a'],
    css:'--bg:#5c1f45;--cab:#b02e66;--cab2:#742b59;--acento:#ff9fc4;--claro:#ffe3ef;--papel:#fff6fa;--tinta:#4a1836;--sub:#f3cde0;--borde:#ff9fc4;--nombre:#b02e66;--ok:#2e8570' },
  chimenea: { emo:'🧦', formas:['✦','★','✧','❄'], cols:['#f59a3c','#ffd9a0','#ffffff'],
    css:'--bg:#2b1d18;--cab:#a5421a;--cab2:#5a2a16;--acento:#f59a3c;--claro:#ffd9a0;--papel:#fff7ec;--tinta:#3a241a;--sub:#e0c9b5;--borde:#c4501b;--nombre:#a5421a;--ok:#55783a' },
  belen:    { emo:'🌟', formas:['★','✦','✧'], cols:['#f0cf7a','#fff0bf','#ffffff'],
    css:'--bg:#0d3b45;--cab:#14606e;--cab2:#0e3f4a;--acento:#f0cf7a;--claro:#fff0bf;--papel:#fdf8ec;--tinta:#0e3640;--sub:#c4dcdc;--borde:#b9782b;--nombre:#8d5a1b;--ok:#2d7a6a' }
};
(function () {
  var h = '';
  for (var k in TEMAS_PAG) if (TEMAS_PAG[k].css) h += 'body.' + k + '{' + TEMAS_PAG[k].css + '}';
  var e = document.createElement('style'); e.textContent = h; document.head.appendChild(e);
})();
