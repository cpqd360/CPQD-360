document.addEventListener('DOMContentLoaded', function() {

// --- 1. CONFIGURAÇÃO BASE DO MAPA ---
    const fundoUrl = './img/Group 65.svg';    
    
    // Confirme se estas são as proporções exatas da nova imagem Group 65
    const imageW = 1920; 
    const imageH = 1193;

    const map = L.map('map', {
        crs: L.CRS.Simple,
        minZoom: -1,
        maxZoom: 3,
        zoomSnap: 0.5,
        maxBoundsViscosity: 0.5,
        zoomControl: false,
        attributionControl: false
    });
    const mobileDetailsQuery = window.matchMedia('(max-width: 768px)');
    const mapDetailsPopup = L.popup({ maxWidth: 320 });
    let activeDetailLayer = null;
    const resetActiveDetail = () => {
        if (!activeDetailLayer) return;
        if (activeDetailLayer.marker && activeDetailLayer.normalIcon) activeDetailLayer.marker.setIcon(activeDetailLayer.normalIcon);
        if (activeDetailLayer.hoverOverlay) activeDetailLayer.hoverOverlay.setOpacity(0);
        activeDetailLayer = null;
    };
    const hideMobileDetails = () => document.dispatchEvent(new CustomEvent('cpqd-mobile-map-hide'));
    const closeMapDetails = () => {
        map.closePopup(mapDetailsPopup);
        hideMobileDetails();
        resetActiveDetail();
    };
    const showMapDetails = (content, latlng, layer) => {
        map.closePopup(mapDetailsPopup);
        hideMobileDetails();
        resetActiveDetail();
        activeDetailLayer = layer;
        if (layer.marker && layer.hoverIcon) layer.marker.setIcon(layer.hoverIcon);
        if (layer.hoverOverlay) layer.hoverOverlay.setOpacity(1);
        if (mobileDetailsQuery.matches) {
            document.dispatchEvent(new CustomEvent('cpqd-map-popup', { detail: content }));
            return;
        }
        map.openPopup(mapDetailsPopup.setLatLng(latlng).setContent(content));
    };
    map.on('popupclose', function(event) {
        if (event.popup === mapDetailsPopup) resetActiveDetail();
    });
    document.addEventListener('cpqd-mobile-map-close', resetActiveDetail);
    mobileDetailsQuery.addEventListener?.('change', closeMapDetails);

    const bounds = [[0, 0], [imageH, imageW]];

    // Camada Única: Fundo + Ruas
    if (fundoUrl) {
        L.imageOverlay(fundoUrl, bounds, { 
            zIndex: 1,
            interactive: false 
        }).addTo(map);
    }
    
    const maxBounds = L.latLngBounds(bounds).pad(0.35);
    map.setMaxBounds(maxBounds);
    map.fitBounds(bounds);

    // --- 2. BASE DE DADOS DOS PRÉDIOS ---
    const prediosData = [
        {
            id: '02',
            nome: '02 - Administração',
            setor: 'Admin',
            pos: [165, 800],
            pinUrl: './img/Pin 02.svg',
            pinHoverUrl: './img/Pin 02 hover.svg',
            pinSize: [17, 17],
            predioUrl: './img/Prédio 2.svg',
            predioHoverUrl: './img/Prédio 02 hover.svg',
            predioBounds: [[217, 674], [159, 814]],
            popup: `
                <div class="custom-popup-header"><h2>Prédio 02 - Administração</h2></div>
                <div class="custom-popup-body">
                    <p><strong>1º Andar</strong><br>Prédio administrativo central do CPQD (RH, Facilites, Segurança do Trabalho).</p>
                    <hr>
                    <p><strong>2ª andar</strong><br>Destinado a presidência e jurídico do CPQD.</p>
                    <a class="popup-details-btn" href="predio.html?id=02">Ver Detalhes Completos</a>
                </div>
            `
        },
        {
            id: '04',
            nome: '04 - Financeiro e Corporativo',
            setor: 'Financeiro',
            pos: [118, 902],
            pinUrl: './img/Pin 04.svg',
            pinHoverUrl: './img/Pin 04 hover.svg',
            pinSize: [17, 17],
            predioUrl: './img/Prédio 4.svg',
            predioHoverUrl: './img/Prédio 04 hover.svg',
            predioBounds: [[244, 862], [109, 913]],
            popup: `
                <div class="custom-popup-header"><h2>Prédio 04 - Corporativo e Financeiro</h2></div>
                <div class="custom-popup-body">
                    <p><strong>Financeiro</strong><br>Prédio responsável pelo setor financeiro e comercial.</p>
                    <hr>
                    <p><strong>Corporativo</strong><br>Responsável por atividades do setor corporativo (DPS, DTIN, DGTIC).</p>
                    <a class="popup-details-btn" href="predio.html?id=04">Ver Detalhes Completos</a>
                </div>
            `
        },
        {
            id: '05',
            nome: '05 - Auditório',
            setor: 'Auditório',
            pos: [329, 774],
            pinUrl: './img/Pin 05.svg',
            pinHoverUrl: './img/Pin 05 hover.svg',
            pinSize: [17, 17],
            predioUrl: './img/Prédio 5 - auditorio.svg',
            predioHoverUrl: './img/Prédio 5 - auditorio hover.svg',
            predioBounds: [[411, 718], [321, 784]],
            popup: `
                <div class="custom-popup-header"><h3>Auditório Principal</h3></div>
                <div class="custom-popup-body">
                    <p><strong>Auditório</strong><br>Sala ampla voltada a eventos corporativos, conferências e cerimônias.</p>
                    <hr>
                    <p><strong>Anfiteatro</strong><br>Espaço semicircular em desnível para aulas, palestras e apresentações.</p>
                    <a class="popup-details-btn" href="predio.html?id=05">Ver Detalhes Completos</a>
                </div>
            `
        },
        {
            id: '12',
            nome: '12 - Laboratório CFOA',
            setor: 'Laboratórios',
            pos: [302, 1140],
            pinUrl: './img/Pin 12.svg',
            pinHoverUrl: './img/Pin 12 hover.svg',
            predioUrl: './img/Prédio 12.svg',
            pinSize: [17, 17],
            predioHoverUrl: './img/Prédio 12 hover.svg',
            predioBounds: [[436, 925], [300, 1148]],
            popup: `
                <div class="custom-popup-header"><h2>Prédio 12 - Laboratórios</h2></div>
                <div class="custom-popup-body">
                    <p><strong>LABORATÓRIO L-12 CFOA</strong><br>Realizam teste para homologação de cabos e fibras.</p>
                    <hr>
                    <p><strong>LABORATÓRIOS ENSAIOS CLIMÁTICOS</strong><br>Simulação de clima para fibras ópticas.</p>
                    <a class="popup-details-btn" href="predio.html?id=12">Ver Detalhes Completos</a>
                </div>
            `
        },
        {
            id: 'L04',
            nome: 'L-04 - Laboratório SARS',
            setor: 'Laboratórios',
            pos: [577, 1331],
            pinUrl: './img/Pin L4.svg',
            pinHoverUrl: './img/Pin L4 hover.svg',
            pinSize: [25, 25],
            predioUrl: './img/Prédio L - 04.svg',
            predioHoverUrl: './img/Prédio L - 04 hover.svg',
            predioBounds: [[756, 1262], [571, 1334]],
            popup: `
                <div class="custom-popup-header"><h3>Laboratório SARS</h3></div>
                <div class="custom-popup-body">
                    <p><strong>LABORATÓRIO DE ENSAIOS</strong><br>Realização de testes técnicos e controle de qualidade de materiais.</p>
                    <hr>
                    <p><strong>CERTIFICAÇÃO SARS</strong><br>Validação e conformidade com os padrões regulatórios SARS.</p>
                    <a class="popup-details-btn" href="predio.html?id=L04">Ver Detalhes Completos</a>
                </div>
            `
        },
        {
            id: '13',
            nome: '13 - Laboratório de Calibração',
            setor: 'Laboratórios',
            pos: [585, 676],
            pinUrl: './img/Pin 13.svg',
            pinHoverUrl: './img/Pin 13 hover.svg',
            pinSize: [17, 17],
            predioUrl: './img/Prédio 13.svg',
            predioHoverUrl: './img/Prédio 13 hover.svg',
            predioBounds: [[666, 601], [566, 684]],
            popup: `
                <div class="custom-popup-header"><h2>Prédio 13 - Laboratórios</h2></div>
                <div class="custom-popup-body">
                    <p><strong>L-13 - LABORATÓRIOS DE CALIBRAÇÃO</strong><br>Serviços de medição e calibração de precisão.</p>
                    <hr>
                    <p><strong>GTEM</strong><br>Calibração mediadores de radiação não ionizantes e eletromagnético.</p>
                    <a class="popup-details-btn" href="predio.html?id=13">Ver Detalhes Completos</a>
                </div>
            `
        },
        {
            id: 'L05',
            nome: 'L-05 - Laboratório SARS',
            setor: 'Laboratórios',
            pos: [950, 1310],
            pinUrl: './img/Pin L5.svg',
            pinSize: [17, 17],
            predioUrl: './img/Prédio L5.svg',
            predioBounds: [[1068, 1265], [936, 1312]],
        },
        {
            id: 'L03',
            nome: 'L-03 - Laboratório SARS',
            setor: 'Laboratórios',
            pos: [788, 1370],
            pinUrl: './img/Pin L3.svg',
            pinSize: [17, 17],
            predioUrl: './img/Prédio L3.svg',
            predioBounds: [[917, 1305], [786, 1376]],
        },
        {       
            id: 'Prédio 20',
            nome: 'Prédio 20',
            setor: 'Laboratórios',
            pos: [1104, 963],
            pinUrl: './img/Pin 20.svg',
            pinSize: [17, 17],
            predioUrl: './img/Prédio 20.svg',
            predioBounds: [[1134, 829], [1102, 966]],
        },       
        {       
            id: 'Prédio 07',
            nome: 'Prédio 07',
            setor: 'Laboratórios',
            pos: [288, 579],
            pinUrl: './img/Pin 07.svg',
            pinSize: [17, 17],
            predioUrl: './img/Prédio 07.svg',
            predioBounds: [[431, 355], [285, 582]],
        },      
        {       
            id: 'Prédio 16',
            nome: 'Prédio 16',
            setor: 'Laboratórios',
            pos: [719, 693],
            pinUrl: './img/Pin 16.svg',
            pinSize: [17, 17],
            predioUrl: './img/Prédio 16.svg',
            predioBounds: [[850, 636], [717, 698]],
        },        
        {       
            id: 'Thiane',
            nome: 'Thiane',
            setor: 'Laboratórios',
            pos: [710, 867],
            pinUrl: './img/ícone restaurante.svg',
            pinHoverUrl: './img/ícone restaurante hover.svg',
            pinSize: [17, 17],
            predioUrl: './img/Prédio 17.svg',
            predioHoverUrl: './img/Prédio 17 hover.svg',
            predioBounds: [[847, 809], [708, 872]],
        },       
        {       
            id: 'Prédio 11',
            nome: 'Prédio 11',
            setor: 'Laboratórios',
            pos: [906, 1002],
            pinUrl: './img/Pin 11.svg',
            pinSize: [17, 17],
            predioUrl: './img/Prédio 11.svg',
            predioBounds: [[1049, 785], [904, 1009]],
        },  
        {       
            id: 'Prédio 27',
            nome: 'Prédio 27',
            setor: 'Laboratórios',
            predioUrl: './img/Prédio 27.svg',
            predioBounds: [[53, 321], [25, 458]],
        }, 
        {       
            id: 'Prédio 30',
            nome: 'Prédio 30',
            setor: 'Laboratórios',
            predioUrl: './img/Prédio 30.svg',
            predioBounds: [[1123, 681], [1103, 794]],
        },             
        {       
            id: 'Prédio 28',
            nome: 'Prédio 28',
            setor: 'Laboratórios',
            predioUrl: './img/Prédio 28.svg',
            predioBounds: [[53, 474], [25, 628]],
        },       
        {   
            id: 'Prédio 26',
            nome: 'Prédio 26',
            setor: 'Laboratórios',
            predioUrl: './img/Prédio 26.svg',
            predioBounds: [[79, 110], [122, 212]],
        },         
        {
            id: 'portaria',
            nome: 'Portaria',
            predioUrl: './img/Portaria.svg',
            predioBounds: [[46, 707], [14, 792]]
        },
        {
            id: 'portaria letreiro',
            nome: 'Portaria',
            predioUrl: './img/PORTARIA (1).svg',
            predioBounds: [[38, 716], [23, 783]]
        },
        {
            id: 'techoa',
            nome: 'Techoa',
            predioUrl: './img/prédio (1).svg',
            predioBounds: [[240, 590], [115, 628]]
        },
        {
            id: 'Data Center',
            nome: 'Data Center',
            pos: [441, 784],
            pinUrl: './img/Pin 06.svg',
            pinSize: [17, 17],
            predioUrl: './img/Prédio 06.svg',
            predioBounds: [[527, 715], [439, 787]]
        },      
        {
            id: 'll',
            nome: 'Laranja Lima',
            pos: [484, 705],
            pinUrl: './img/ícone restaurante.svg',
            pinHoverUrl: './img/ícone restaurante hover.svg',
            pinSize: [17, 17],
            predioUrl: './img/Laranja lima.svg',
            predioHoverUrl: './img/Laranja lima hover.svg',
            predioBounds: [[530, 637], [481, 707]]
        },
        {
            id: 'le café',
            nome: 'Le café',
            pos: [860, 967],
            pinUrl: './img/ícone restaurante.svg',
            pinHoverUrl: './img/ícone restaurante hover.svg',
            pinSize: [17, 17],
            predioUrl: './img/Laranja lima.svg',
            predioHoverUrl: './img/Laranja lima hover.svg',
            predioBounds: [[886, 926], [858, 968]]
        },
        {
            id: 'Predios 3',
            nome: 'Predios 3',
            predioUrl: './img/Prédio 03.svg',
            predioBounds: [[353, 1254], [279, 1285]]
        },
{
            id: 'complexo-1',
            nome: 'Complexo 1',
            predioUrl: './img/Rectangle 56.svg',
            predioBounds: [[858, 914], [728, 938]]
        },
        {
            id: 'complexo-2',
            nome: 'Complexo 2',
            predioUrl: './img/Rectangle 57.svg',
            predioBounds: [[858, 956], [728, 980]]
        },
        {
            id: 'complexo-3',
            nome: 'Complexo 3',
            predioUrl: './img/Rectangle 58.svg',
            predioBounds: [[858, 998], [728, 1022]]
        },
        {
            id: 'complexo-4',
            nome: 'Complexo 4',
            predioUrl: './img/Rectangle 59.svg',
            predioBounds: [[858, 1040], [728, 1064]]
        },
        {
            id: 'ambulatorio',
            nome: 'Ambulatório',
            numero: 'A',
            setor: 'Ambulatório',
            pos: [731, 1103],
            pinUrl: './img/Pin ambulatório hover.svg',
            pinHoverUrl: './img/Pin ambulatório hover.svg',
            pinSize: [17, 17],
            predioUrl: './img/Ambulatório.svg',
            predioHoverUrl: './img/Ambulatório hover.svg',
            predioBounds: [[858, 1082], [728, 1106]],
            popup: `
                <div class="custom-popup-header"><h2>Ambulatório (A)</h2></div>
                <div class="custom-popup-body"><p>Não há outras informações cadastradas para este local.</p></div>
            `
        },
        {
            id: 'complexo-5',
            nome: 'Complexo 5',
            predioUrl: './img/Rectangle 61.svg',
            predioBounds: [[858, 1124], [728, 1148]]
        },
        {
            id: 'Prédio L2',
            nome: 'Prédio L2',
            pos: [787, 1302],
            pinUrl: './img/Pin L2.svg',
            pinSize: [17, 17],
            predioUrl: './img/Prédio L4.svg',
            predioBounds: [[913, 1256], [772, 1304]]
        },
        {
            id: 'Villani',
            nome: 'Villani',
            pos: [391, 272],
            pinUrl: './img/ícone restaurante.svg',
            pinHoverUrl: './img/ícone restaurante hover.svg',
            pinSize: [17, 17],
            predioUrl: './img/VIllani.svg',
            predioHoverUrl: './img/VIllani hover.svg',
            predioBounds: [[422, 193], [355, 282]]
        },
        {
            id: 'estacionamento-1',
            nome: 'Estacionamento 1',
            pos: [902, 713],
            pinUrl: './img/Pin estacionamento.svg',
            pinSize: [15, 15],
            predioUrl: './img/Estacionamento 1.svg',
            predioBounds: [[1050, 1048], [902, 1154]] 
        },
        {
            id: 'estacionamento-2',
            nome: 'Estacionamento 2',
            pos: [115, 1139],
            pinUrl: './img/Pin estacionamento.svg',
            pinSize: [15, 15],
            predioUrl: './img/Estacionamento 2.svg',
            predioBounds: [[277, 963], [112, 1142]]
        },
        {
            id: 'estacionamento-3',
            nome: 'Estacionamento 3',
            pos: [742, 572],
            pinUrl: './img/Pin estacionamento.svg',
            pinSize: [15, 15],
            predioUrl: './img/Estacionamento 3.svg',
            predioBounds: [[874, 348], [738, 574]]
        },
        {
            id: 'estacionamento-4',
            nome: 'Estacionamento 4',
            pos: [501, 1140],
            pinUrl: './img/Pin estacionamento.svg',
            pinSize: [15, 15],
            predioUrl: './img/Estacionamento 4.svg',
            predioBounds: [[671, 1112], [500, 1145]]
        },
        {
            id: 'estacionamento-5',
            nome: 'Estacionamento 5',
            pos: [517, 379],
            pinUrl: './img/Pin estacionamento.svg',
            pinSize: [15, 15],
            predioUrl: './img/Estacionamento 5.svg',
            predioBounds: [[1168, 1144], [1082, 1172]]
        },
        {
            id: 'estacionamento-6',
            nome: 'Estacionamento 6',
            pos: [24, 683],
            pinUrl: './img/Pin estacionamento.svg',
            pinSize: [15, 15],
            predioUrl: './img/Estacionamento 6.svg',
            predioBounds: [[906, 1384], [794, 1478]]
        },
        {
            id: 'estacionamento-7',
            nome: 'Estacionamento 7',
            pos: [14, 1545],
            pinUrl: './img/Pin estacionamento.svg',
            pinSize: [15, 15],
            predioUrl: './img/Estacionamento 7.svg',
            predioBounds: [[62, 244], [4, 290]]
        },
        {
            id: 'estacionamento-8',
            nome: 'Estacionamento 8',
            pos: [14, 1432],
            pinUrl: './img/Pin estacionamento.svg',
            pinSize: [15, 15],
            predioUrl: './img/Estacionamento 8.svg',
            predioBounds: [[644, 915], [563, 990]]
        },
        {
            id: 'estacionamento-9',
            nome: 'Estacionamento 9',
            pos: [14, 1319],
            pinUrl: './img/Pin estacionamento.svg',
            pinSize: [15, 15],
            predioUrl: './img/Estacionamento 9.svg',
            predioBounds: [[988, 643], [901, 715]]
        },
        {
            id: 'estacionamento-10',
            nome: 'Estacionamento 10',
            pos: [25, 943],
            pinUrl: './img/Pin estacionamento.svg',
            pinSize: [15, 15],
            predioUrl: './img/Estacionamento 10.svg',
            predioBounds: [[666, 334], [513, 381]]
        },
        {
            id: 'estacionamento-20',
            nome: 'Estacionamento 20',
            pos: [4, 285],
            pinUrl: './img/Pin estacionamento.svg',
            pinSize: [15, 15],
            predioUrl: './img/Estacionamento 20.svg',
            predioBounds: [[263, 341], [109, 529]]
        },
        {
            id: 'estacionamento-21',
            nome: 'Estacionamento 21',
            pos: [148, 1686],
            pinUrl: './img/Pin estacionamento.svg',
            pinSize: [15, 15],
            predioUrl: './img/Estacionamento 21.svg',
            predioBounds: [[56, 637], [21, 685]]
        },
        {
            id: 'estacionamento-22',
            nome: 'Estacionamento 22',
            pos: [240, 1703],
            pinUrl: './img/Pin estacionamento.svg',
            pinSize: [15, 15],
            predioUrl: './img/Estacionamento 22.svg',
            predioBounds: [[85, 1229], [4, 1321]]
        },
        {
            id: 'estacionamento-23',
            nome: 'Estacionamento 23',
            pos: [240, 1438],
            pinUrl: './img/Pin estacionamento.svg',
            pinSize: [15, 15],
            predioUrl: './img/Estacionamento 23.svg',
            predioBounds: [[85, 1341], [4, 1433]]
        },
        {
            id: 'estacionamento-24',
            nome: 'Estacionamento 24',
            pos: [163, 1290],
            pinUrl: './img/Pin estacionamento.svg',
            pinSize: [15, 15],
            predioUrl: './img/Estacionamento 24.svg',
            predioBounds: [[290, 1620], [239, 1705]]
        },
        {
            id: 'estacionamento-25',
            nome: 'Estacionamento 25',
            pos: [407, 1331],
            pinUrl: './img/Pin estacionamento.svg',
            pinSize: [15, 15],
            predioUrl: './img/Estacionamento 25.svg',
            predioBounds: [[654, 499], [558, 574]]
        },
        {
            id: 'estacionamento-26',
            nome: 'Estacionamento 26',
            pos: [110, 526],
            pinUrl: './img/Pin estacionamento.svg',
            pinSize: [15, 15],
            predioUrl: './img/Estacionamento 26.svg',
            predioBounds: [[290, 1350], [239, 1445]]
        },
        {
            id: 'estacionamento-27',
            nome: 'Estacionamento 27',
            pos: [1084, 1171],
            pinUrl: './img/Pin estacionamento.svg',
            pinSize: [15, 15],
            predioUrl: './img/Estacionamento 27.svg',
            predioBounds: [[85, 1455], [4, 1547]]
        },
        {
            id: 'estacionamento-28',
            nome: 'Estacionamento 28',
            pos: [908, 1152],
            pinUrl: './img/Pin estacionamento.svg',
            pinSize: [15, 15],
            predioUrl: './img/Estacionamento 28.svg',
            predioBounds: [[247, 1245], [158, 1292]]
        },
        {
            id: 'estacionamento-29',
            nome: 'Estacionamento 29',
            pos: [567, 988],
            pinUrl: './img/Pin estacionamento.svg',
            pinSize: [15, 15],
            predioUrl: './img/Estacionamento 29.svg',
            predioBounds: [[229, 1353], [147, 1705]]
        },
        {
            id: 'estacionamento-30',
            nome: 'Estacionamento 30',
            pos: [914, 441],
            pinUrl: './img/Pin estacionamento.svg',
            pinSize: [15, 15],
            predioUrl: './img/Estacionamento 30.svg',
            predioBounds: [[1005, 338], [915, 444]]
        },
        {
            id: 'estacionamento-31',
            nome: 'Estacionamento 31',
            pos: [795, 1475],
            pinUrl: './img/Pin estacionamento.svg',
            pinSize: [15, 15],
            predioUrl: './img/Estacionamento 31.svg',
            predioBounds: [[57, 869], [24, 951]]
        },
        {
            id: 'estacionamento-32',
            nome: 'Estacionamento 32',
            pos: [563, 572],
            pinUrl: './img/Pin estacionamento.svg',
            pinSize: [15, 15],
            predioUrl: './img/Estacionamento 32.svg',
            predioBounds: [[502, 1255], [405, 1339]]
        }
    ];

    // Classification stays separate from building sectors so parking can be filtered on its own.
    prediosData.forEach(p => {
        p.tipo = p.id.startsWith('estacionamento-') ? 'estacionamento' : 'predio';
    });

    // --- 3. CRIAÇÃO DOS MARCADORES ---
    const markersGroup = {};
    const sectorLayers = [];

    prediosData.forEach(p => {
        let predioNormal = null;
        let predioHover = null;
        let iconNormal = null;
        let iconHover = null;
        const popupHtml = p.popup || `
            <div class="custom-popup-header"><h2>${p.numero ? `Prédio ${p.numero} - ` : ''}${p.nome}</h2></div>
        `;

        // 1. CARREGA AS IMAGENS DO PRÉDIO
        if (p.predioUrl && p.predioBounds) {
            predioNormal = L.imageOverlay(p.predioUrl, p.predioBounds, {
                opacity: 1, 
                interactive: p.tipo === 'predio',
                zIndex: 10
            }).addTo(map);

            if (p.predioHoverUrl) {
                predioHover = L.imageOverlay(p.predioHoverUrl, p.predioBounds, {
                    opacity: 0, 
                    interactive: false,
                    zIndex: 11
                }).addTo(map);
            }
        }

        const sectorLayer = {
            setor: p.setor,
            tipo: p.tipo,
            marker: null,
            normalOverlay: predioNormal,
            hoverOverlay: predioHover,
            normalIcon: null,
            hoverIcon: null,
            popupContent: popupHtml
        };
        sectorLayers.push(sectorLayer);

        // 2. CRIA O PINO E A INTERATIVIDADE APENAS SE HOUVER COORDENADA (p.pos)
        if (p.pos) {
            const size = p.pinSize || [40, 40];
            const anchor = p.pinSize ? [size[0] / 2, size[1] / 2] : [20, 25];
            iconNormal = L.icon({ iconUrl: p.pinUrl, iconSize: size, iconAnchor: anchor, popupAnchor: [0, -size[1]] });
            iconHover = p.pinHoverUrl ? L.icon({ iconUrl: p.pinHoverUrl, iconSize: size, iconAnchor: anchor, popupAnchor: [0, -size[1]] }) : iconNormal;

            const marker = L.marker(p.pos, { icon: iconNormal }).addTo(map);
            if (p.tipo === 'predio') marker.on('click', function(event) {
                showMapDetails(popupHtml, event.latlng, sectorLayer);
            });
            
            marker.on('mouseover', function() {
                this.setIcon(iconHover);
                // Keep the interactive geometry visible beneath the non-interactive hover artwork.
                if (predioHover) predioHover.setOpacity(1);   
            });
            
            marker.on('mouseout', function() {
                if (activeDetailLayer !== sectorLayer) {
                    this.setIcon(iconNormal);
                    if (predioHover) predioHover.setOpacity(0);   
                }
            });

            marker.setor = p.setor;
            marker.tipo = p.tipo;
            marker.nome = p.nome;
            markersGroup[p.id] = marker;
            sectorLayer.marker = marker;
            sectorLayer.normalIcon = iconNormal;
            sectorLayer.hoverIcon = iconHover;
        }

        // The existing SVG overlay is the hit area, so roads and empty map space stay inert.
        if (predioNormal && p.tipo === 'predio') {
            predioNormal.on('click', function(event) {
                showMapDetails(popupHtml, event.latlng, sectorLayer);
            });
            predioNormal.on('mouseover', function() {
                if (sectorLayer.marker) sectorLayer.marker.setIcon(iconHover);
                if (predioHover) predioHover.setOpacity(1);
            });
            predioNormal.on('mouseout', function() {
                if (activeDetailLayer === sectorLayer) return;
                if (sectorLayer.marker) sectorLayer.marker.setIcon(iconNormal);
                if (predioHover) predioHover.setOpacity(0);
            });
        }
    });

    // --- ABRIR E FECHAR O PAINEL LATERAL ---
    const sidebar = document.querySelector('.map-sidebar');
    const sidebarContent = document.getElementById('map-sidebar-content');
    const sidebarToggle = document.getElementById('sidebar-toggle');
    const mobileSidebarQuery = window.matchMedia('(max-width: 768px)');

    if (sidebar && sidebarContent && sidebarToggle) {
        const setSidebarCollapsed = collapsed => {
            sidebar.classList.toggle('collapsed', collapsed);
            sidebarToggle.setAttribute('aria-expanded', String(!collapsed));
            sidebarToggle.setAttribute('aria-label', collapsed ? 'Abrir menu lateral' : 'Fechar menu lateral');
            sidebarContent.toggleAttribute('inert', collapsed);
            sidebarContent.setAttribute('aria-hidden', String(collapsed));
        };

        sidebar.addEventListener('transitionend', function(event) {
            if (event.target === sidebar && event.propertyName === 'transform') {
                map.invalidateSize({ pan: false });
            }
        });

        sidebarToggle.addEventListener('click', function() {
            setSidebarCollapsed(!sidebar.classList.contains('collapsed'));
        });

        const handleMobileSidebarChange = event => setSidebarCollapsed(event.matches);
        if (mobileSidebarQuery.addEventListener) {
            mobileSidebarQuery.addEventListener('change', handleMobileSidebarChange);
        } else {
            mobileSidebarQuery.addListener(handleMobileSidebarChange);
        }

        setSidebarCollapsed(mobileSidebarQuery.matches);
    }

// Centraliza o prédio na tela deixando espaço acima para o popup aparecer inteiro
    function focarNoPredio(predioObj) {
        const targetMarker = markersGroup[predioObj.id];
        if (!targetMarker) return;

        const targetZoom = 1;
        const pinLatLng = targetMarker.getLatLng();

        // Usa o centro horizontal do prédio (se existir) mantendo a altura do pino como referência
        let baseLatLng = pinLatLng;
        if (predioObj.predioBounds) {
            try {
                const center = L.latLngBounds(predioObj.predioBounds).getCenter();
                baseLatLng = L.latLng(pinLatLng.lat, center.lng);
            } catch (e) {
                baseLatLng = pinLatLng;
            }
        }

        // Converte para pixels no zoom de destino para deslocar com precisão
        const point = map.project(baseLatLng, targetZoom);

        // Sobe a câmera 130px (empurra o prédio e o pino para baixo para caber o popup inteiro)
        point.y -= 130;

        // Se o menu lateral estiver aberto, compensa levemente para centralizar na área livre
        if (sidebar && !sidebar.classList.contains('collapsed')) {
            point.x -= 60;
        }

        const destino = map.unproject(point, targetZoom);

        // Abre o popup sem disparar o autoPan antigo para não brigar com o flyTo
        const targetLayer = sectorLayers.find(layer => layer.marker === targetMarker);
        if (targetLayer) showMapDetails(targetLayer.popupContent, pinLatLng, targetLayer);

        map.flyTo(destino, targetZoom, { duration: 0.8 });
    }

    // --- 4. INTERAÇÃO COM A LISTA LATERAL ---
    const listItems = document.querySelectorAll('.building-list li');
    
    listItems.forEach(item => {
        item.addEventListener('click', function() {
            const text = this.innerText;
            const locationId = this.dataset.locationId;
            const predioObj = prediosData.find(p => p.id === locationId) ||
                prediosData.find(p => text.includes(p.nome) || text.startsWith(p.id));

            if (predioObj && markersGroup[predioObj.id]) {
                focarNoPredio(predioObj);

                listItems.forEach(i => i.classList.remove('active'));
                this.classList.add('active');
            }
        });
    });

    // --- 5. FILTROS POR SETOR (TAGS) ---
    const tagButtons = document.querySelectorAll('.sector-filter-group .tag-btn');

    tagButtons.forEach(btn => {
        btn.addEventListener('click', function() {
            tagButtons.forEach(b => b.classList.remove('active'));
            this.classList.add('active');

            const categoria = this.innerText.trim();

            sectorLayers.forEach(layer => {
                // Overlays sem setor continuam com o comportamento atual: sempre visíveis.
                if (!layer.setor) return;

                const deveExibir = categoria === 'Todos' || layer.setor === categoria;

                if (layer.marker) {
                    if (!deveExibir && layer.marker.isPopupOpen()) {
                        layer.marker.closePopup();
                    }
                    if (layer.normalIcon) layer.marker.setIcon(layer.normalIcon);
                    if (deveExibir) {
                        map.addLayer(layer.marker);
                    } else {
                        map.removeLayer(layer.marker);
                    }
                }

                if (layer.normalOverlay) {
                    layer.normalOverlay.setOpacity(1);
                    if (deveExibir) {
                        map.addLayer(layer.normalOverlay);
                    } else {
                        map.removeLayer(layer.normalOverlay);
                    }
                }

                if (layer.hoverOverlay) {
                    layer.hoverOverlay.setOpacity(0);
                    if (deveExibir) {
                        map.addLayer(layer.hoverOverlay);
                    } else {
                        map.removeLayer(layer.hoverOverlay);
                    }
                }
            });
        });
    });

    // Parking is a location category, independent from building sectors.
    const parkingFilter = document.getElementById('parking-filter');
    const setParkingVisible = visible => {
        sectorLayers.filter(layer => layer.tipo === 'estacionamento').forEach(layer => {
            if (layer.marker) {
                if (!visible && layer.marker.isPopupOpen()) layer.marker.closePopup();
                if (visible) map.addLayer(layer.marker);
                else map.removeLayer(layer.marker);
            }
            if (layer.normalOverlay) {
                if (visible) map.addLayer(layer.normalOverlay);
                else map.removeLayer(layer.normalOverlay);
            }
            if (layer.hoverOverlay) {
                if (visible) map.addLayer(layer.hoverOverlay);
                else map.removeLayer(layer.hoverOverlay);
            }
        });
    };
    if (parkingFilter) {
        parkingFilter.addEventListener('click', function() {
            const visible = this.getAttribute('aria-pressed') !== 'true';
            this.setAttribute('aria-pressed', String(visible));
            this.classList.toggle('active', visible);
            setParkingVisible(visible);
        });
    }

    // --- 6. BARRA DE PESQUISA MINIMALISTA ---
    const searchInput = document.getElementById('search-input');
    const searchResultsList = document.getElementById('search-results-list');

    if (searchInput && searchResultsList) {
        searchInput.addEventListener('input', function() {
            const query = this.value.toLowerCase().trim();
            searchResultsList.innerHTML = '';

            if (query === '') {
                searchResultsList.classList.remove('has-results');
                return;
            }

            const correspondentes = prediosData.filter(p =>
                p.tipo === 'predio' && p.pos &&
                (p.nome.toLowerCase().includes(query) || p.id.toLowerCase().includes(query))
            );

            if (correspondentes.length > 0) {
                searchResultsList.classList.add('has-results');
                
                correspondentes.forEach(p => {
                    const li = document.createElement('li');
                    li.textContent = p.nome;
                    li.addEventListener('click', function() {
                        if (markersGroup[p.id]) {
                            focarNoPredio(p);
                            
                            searchResultsList.classList.remove('has-results');
                            searchInput.value = '';
                        }
                    });
                    searchResultsList.appendChild(li);
                });
            } else {
                searchResultsList.classList.remove('has-results');
            }
        });

        document.addEventListener('click', function(e) {
            if (!searchInput.closest('.map-sidebar').contains(e.target)) {
                searchResultsList.classList.remove('has-results');
            }
        });
    }

// --- 7. BOTÃO RESET ---
    const resetBtn = document.getElementById('reset-map-btn');
    if (resetBtn) {
        resetBtn.addEventListener('click', function() {
            map.closePopup(); // Fecha qualquer popup aberto e reseta o hover do prédio

            // Volta o filtro de setor para "Todos" e reexibe todos os prédios no mapa
            const todosBtn = Array.from(tagButtons).find(
                btn => btn.innerText.trim() === 'Todos'
            );
            if (todosBtn) todosBtn.click();
            if (parkingFilter && parkingFilter.getAttribute('aria-pressed') !== 'true') parkingFilter.click();

            // Remove a seleção de todos os itens da lista lateral de prédios
            listItems.forEach(item => item.classList.remove('active'));

            // Limpa a barra de pesquisa, caso haja algum texto digitado
            if (searchInput) searchInput.value = '';
            if (searchResultsList) {
                searchResultsList.innerHTML = '';
                searchResultsList.classList.remove('has-results');
            }

            map.fitBounds(bounds); // Restaura o enquadramento original do mapa
        });
    }

    // Navegação direta para uma localização já cadastrada no mapa. Parâmetros
    // sem correspondência são preservados na URL, mas não geram pontos fictícios.
    const requestedLocation = new URLSearchParams(window.location.search).get('loc');
    if (requestedLocation) {
        const normalizedLocation = requestedLocation.trim().toLowerCase();
        const target = prediosData.find(p =>
            p.id.toLowerCase() === normalizedLocation ||
            p.nome.toLowerCase() === normalizedLocation
        );

        if (target && markersGroup[target.id]) {
            focarNoPredio(target);
        } else {
            console.warn(`Localização "${requestedLocation}" não possui ponto cadastrado no mapa.`);
        }
    }

});
