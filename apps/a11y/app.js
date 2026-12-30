(function () {
  var bar = document.getElementById('bar');
  var hero = document.querySelector('.hero .cta');
  if (!bar || !hero || !('IntersectionObserver' in window)) return;
  var io = new IntersectionObserver(function (entries) {
    var visible = entries[0].isIntersecting;
    bar.classList.toggle('on', !visible);
    bar.setAttribute('aria-hidden', visible ? 'true' : 'false');
  }, { rootMargin: '0px 0px -40px 0px' });
  io.observe(hero);
})();
