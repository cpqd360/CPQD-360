// Tela de detalhe do prédio: predio.html?id=12
// Os dados vêm de data/predios.json. Para incluir um prédio, basta acrescentar um bloco lá.
(function () {
    'use strict';

    const params = new URLSearchParams(window.location.search);
    const idPedido = (params.get('id') || '').trim().toLowerCase();

    const conteudo = document.getElementById('predio-conteudo');
    const erro = document.getElementById('predio-erro');
    const erroTexto = document.getElementById('predio-erro-texto');
    const caminhoNome = document.getElementById('predio-caminho-nome');

    // Cria um elemento. Usa textContent, então o texto do JSON nunca vira HTML.
    function el(tag, classe, texto) {
        const no = document.createElement(tag);
        if (classe) no.className = classe;
        if (texto !== undefined && texto !== null) no.textContent = texto;
        return no;
    }

    function classeSetor(setor) {
        return (setor || '').toLowerCase() === 'laboratórios' ? 'lab' : 'pd';
    }

    function mostrarErro(mensagem) {
        conteudo.hidden = true;
        caminhoNome.textContent = 'Não encontrado';
        erroTexto.textContent = mensagem;
        erro.hidden = false;
    }

    // Foto: tenta img/predios/<id>.jpg (ou o campo "foto" do JSON).
    // Enquanto o arquivo não existir, fica o espaço reservado.
    function criarFoto(predio) {
        const caixa = el('div', 'predio-foto');
        const rotulo = el('div', 'predio-foto-rotulo');
        rotulo.appendChild(el('strong', null, 'Foto do prédio ' + predio.numero));
        rotulo.appendChild(el('span', null, 'Em breve'));
        caixa.appendChild(rotulo);

        const img = new Image();
        img.className = 'predio-foto-img';
        img.alt = 'Foto do prédio ' + predio.numero + ' - ' + predio.nome;
        img.addEventListener('load', function () {
            caixa.appendChild(img);
            rotulo.hidden = true;
        });
        img.src = predio.foto || 'img/predios/' + predio.id + '.jpg';
        return caixa;
    }

    function criarInfo(predio) {
        const info = el('div', 'predio-card predio-info');

        const selo = el('div', 'predio-selo');
        selo.appendChild(el('div', 'predio-numero', predio.numero));
        const setor = el('span', 'predio-setor ' + classeSetor(predio.setor));
        setor.appendChild(el('span', 'dot'));
        setor.appendChild(document.createTextNode(predio.setor));
        selo.appendChild(setor);
        info.appendChild(selo);

        const titulo = el('div');
        titulo.appendChild(el('h1', null, predio.nome));
        titulo.appendChild(el('p', 'predio-sub', 'Prédio ' + predio.numero));
        info.appendChild(titulo);

        if (predio.descricao) {
            info.appendChild(el('p', 'predio-descricao', predio.descricao));
        }

        // Campos opcionais: só aparecem se existirem no JSON.
        const meta = [
            ['Horário', predio.horario],
            ['Responsável', predio.responsavel],
            ['Contato', predio.contato]
        ].filter(function (m) { return m[1]; });

        if (meta.length) {
            const caixa = el('div', 'predio-meta');
            meta.forEach(function (m) {
                const linha = el('div');
                linha.appendChild(el('strong', null, m[0] + ': '));
                linha.appendChild(document.createTextNode(m[1]));
                caixa.appendChild(linha);
            });
            info.appendChild(caixa);
        }

        // temPin: false esconde o botão (prédio que ainda não tem pin no mapa).
        if (predio.temPin !== false) {
            const botao = el('a', 'predio-btn', 'Ver no mapa');
            botao.href = 'mapa.html?loc=' + encodeURIComponent(predio.id);
            info.appendChild(botao);
        }
        return info;
    }

    function criarSecoes(predio) {
        if (!predio.secoes || !predio.secoes.length) return null;

        const grade = el('section', 'predio-secoes');
        predio.secoes.forEach(function (s) {
            const card = el('article', 'predio-card predio-secao');
            card.appendChild(el('h2', null, s.titulo));
            if (s.subtitulo) card.appendChild(el('p', 'predio-secao-sub', s.subtitulo));
            if (s.texto) card.appendChild(el('p', null, s.texto));
            if (s.itens && s.itens.length) {
                const lista = el('ul');
                s.itens.forEach(function (item) { lista.appendChild(el('li', null, item)); });
                card.appendChild(lista);
            }
            if (s.nota) card.appendChild(el('p', 'predio-nota', s.nota));
            grade.appendChild(card);
        });
        return grade;
    }

    function criarOutros(atual, todos) {
        const outros = todos.filter(function (p) { return p.id !== atual.id; });
        if (!outros.length) return null;

        const caixa = el('section', 'predio-card predio-outros');
        caixa.appendChild(el('h2', null, 'OUTROS PRÉDIOS'));
        const lista = el('ul');
        outros.forEach(function (p) {
            const item = el('li');
            const link = el('a');
            link.href = 'predio.html?id=' + encodeURIComponent(p.id);
            link.appendChild(el('span', 'dot ' + classeSetor(p.setor)));
            link.appendChild(document.createTextNode(p.numero + ' - ' + p.nome));
            item.appendChild(link);
            lista.appendChild(item);
        });
        caixa.appendChild(lista);
        return caixa;
    }

    function montar(predio, todos) {
        document.title = predio.nome + ' | Bússola da Jornada - CPQD 360';
        caminhoNome.textContent = predio.numero + ' - ' + predio.nome;

        conteudo.textContent = '';
        const hero = el('section', 'predio-hero');
        hero.appendChild(criarFoto(predio));
        hero.appendChild(criarInfo(predio));
        conteudo.appendChild(hero);

        const secoes = criarSecoes(predio);
        if (secoes) conteudo.appendChild(secoes);

        const outros = criarOutros(predio, todos);
        if (outros) conteudo.appendChild(outros);
    }

    fetch('data/predios.json')
        .then(function (resposta) {
            if (!resposta.ok) throw new Error('HTTP ' + resposta.status);
            return resposta.json();
        })
        .then(function (predios) {
            const predio = predios.find(function (p) {
                return p.id.toLowerCase() === idPedido;
            });
            if (!predio) {
                mostrarErro('Não encontramos esse prédio. Volte ao mapa e escolha um dos prédios disponíveis.');
                return;
            }
            montar(predio, predios);
        })
        .catch(function () {
            mostrarErro('Não foi possível carregar as informações do prédio. Se você abriu o arquivo direto do computador, use um servidor local (como a extensão Live Server do VS Code).');
        });
})();
