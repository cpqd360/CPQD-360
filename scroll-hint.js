(function () {
    'use strict';

    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'scroll-hint';
    botao.setAttribute('aria-label', 'Rolar para ver mais conteúdo');
    botao.innerHTML =
        '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
        'stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
        '<polyline points="6 9 12 15 18 9"></polyline></svg>';
    document.body.appendChild(botao);

    function atualizar() {
        const restante = document.documentElement.scrollHeight - window.innerHeight - window.scrollY;
        botao.classList.toggle('visivel', restante > 80);
    }

    botao.addEventListener('click', function () {
        window.scrollBy({ top: window.innerHeight * 0.8, behavior: 'smooth' });
    });

    window.addEventListener('scroll', atualizar, { passive: true });
    window.addEventListener('resize', atualizar);
    window.addEventListener('load', atualizar);
    if ('ResizeObserver' in window) {
        new ResizeObserver(atualizar).observe(document.body);
    }
    atualizar();
})();