(function () {
    "use strict";

    function initializeWeMover() {
        const animationContainer = document.getElementById("weMoverAnimation");
        const trigger = document.getElementById("weMoverTrigger");
        const modal = document.getElementById("weMoverModal");

        if (!animationContainer || !trigger || !modal) return;

        const dialog = modal.querySelector(".wemover-modal-dialog");
        const closeControls = modal.querySelectorAll("[data-wemover-close]");
        let previousFocus = null;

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

        function openModal() {
            previousFocus = document.activeElement;
            modal.classList.add("is-open");
            modal.setAttribute("aria-hidden", "false");
            document.body.classList.add("wemover-modal-open");
            dialog.focus();
        }

        function closeModal() {
            modal.classList.remove("is-open");
            modal.setAttribute("aria-hidden", "true");
            document.body.classList.remove("wemover-modal-open");

            if (previousFocus && typeof previousFocus.focus === "function") {
                previousFocus.focus();
            }
        }

        trigger.addEventListener("click", openModal);
        closeControls.forEach(function (control) {
            control.addEventListener("click", closeModal);
        });

        document.addEventListener("keydown", function (event) {
            if (event.key === "Escape" && modal.classList.contains("is-open")) {
                closeModal();
            }
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initializeWeMover);
    } else {
        initializeWeMover();
    }
})();
