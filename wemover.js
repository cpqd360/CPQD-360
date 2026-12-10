(function () {
    "use strict";

    function initializeWeMover() {
        const animationContainer = document.getElementById("weMoverAnimation");

        if (!animationContainer) return;

        // Inicializa a animação quando a biblioteca Lottie estiver disponível.
        if (window.lottie) {
            window.lottie.loadAnimation({
                container: animationContainer,
                renderer: "svg",
                loop: true,
                autoplay: true,
                path: "img/WeMoverColabIDLE.lot"
            });
        } else {
            console.error("We Mover: a biblioteca Lottie não foi carregada.");
        }
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initializeWeMover);
    } else {
        initializeWeMover();
    }
})();