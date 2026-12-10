document.addEventListener('DOMContentLoaded', function () {
    const toggleBtn = document.getElementById('menu-toggle');
    const nav = document.getElementById('main-nav');

    if (!toggleBtn || !nav) return;

    function setMenuOpen(isOpen) {
        toggleBtn.classList.toggle('open', isOpen);
        nav.classList.toggle('open', isOpen);
        toggleBtn.setAttribute('aria-expanded', String(isOpen));
        toggleBtn.setAttribute('aria-label', isOpen ? 'Fechar menu' : 'Abrir menu');
    }

    toggleBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        setMenuOpen(!nav.classList.contains('open'));
    });

    // Fecha ao clicar em qualquer item do menu
    nav.querySelectorAll('a').forEach(link => {
        link.addEventListener('click', () => setMenuOpen(false));
    });

    // Fecha ao tocar fora do cabeçalho
    document.addEventListener('click', function (e) {
        if (!nav.contains(e.target) && !toggleBtn.contains(e.target)) {
            setMenuOpen(false);
        }
    });

    // Fecha ao apertar ESC
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') setMenuOpen(false);
    });

    // Fecha automaticamente ao voltar para tela de desktop
    window.matchMedia('(min-width: 769px)').addEventListener('change', function (e) {
        if (e.matches) setMenuOpen(false);
    });
});