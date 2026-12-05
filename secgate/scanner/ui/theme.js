// Тема до первой отрисовки (без мигания): выбор оператора из localStorage, иначе — системная
(function () {
  try {
    var t = localStorage.getItem('sg-theme');
    if (t === 'dark' || t === 'light') document.documentElement.dataset.theme = t;
  } catch (e) {}
})();
