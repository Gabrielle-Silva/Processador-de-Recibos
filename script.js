const fileInput = document.getElementById('pdfFile');
const dropZone = document.getElementById('dropZone');
const statusDiv = document.getElementById('status');

// Configura o worker do PDF.js de forma compatível
pdfjsLib.GlobalWorkerOptions.workerSrc =
	'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/2.16.105/pdf.worker.min.js';

dropZone.addEventListener('click', () => fileInput.click());

fileInput.addEventListener('change', (e) => {
	const file = e.target.files[0];
	if (file) processarPDF(file);
});

async function processarPDF(file) {
	statusDiv.className = 'loading';
	statusDiv.innerText = 'Lendo e analisando a estrutura do PDF...';

	try {
		// Gera buffers separados para evitar o erro de "detached ArrayBuffer"
		const bufferOriginal = await file.arrayBuffer();
		const dadosTexto = new Uint8Array(bufferOriginal.slice(0));
		const dadosCorte = new Uint8Array(bufferOriginal.slice(0));

		// 1. Usa o PDF.js para extrair o texto de verdade de forma limpa e visível
		const loadingTask = pdfjsLib.getDocument({ data: dadosTexto });
		const pdfTextDoc = await loadingTask.promise;
		const totalPages = pdfTextDoc.numPages;

		// 2. Carrega na pdf-lib para fazer a manipulação física posterior
		const pdfDocParaCorte = await PDFLib.PDFDocument.load(dadosCorte);

		const funcionarioPaginas = {};

		for (let i = 1; i <= totalPages; i++) {
			statusDiv.innerText = `Analisando página ${i} de ${totalPages}...`;

			const page = await pdfTextDoc.getPage(i);
			const textContent = await page.getTextContent();

			// Une as strings da página separando-as por um espaço simples
			const textoPagina = textContent.items.map((item) => item.str).join(' ');

			// Aplica a nova extração calibrada pelo teste de diagnóstico
			let nomeFuncionario = extrairNomeBaseadoNoDiagnostico(textoPagina);

			if (!nomeFuncionario) {
				nomeFuncionario = `Funcionario_Desconhecido_Pag_${i}`;
			}

			if (!funcionarioPaginas[nomeFuncionario]) {
				funcionarioPaginas[nomeFuncionario] = [];
			}
			// Vincula o índice físico da página (base 0) ao funcionário encontrado
			funcionarioPaginas[nomeFuncionario].push(i - 1);
		}

		statusDiv.innerText = 'Agrupando páginas e gerando arquivo ZIP...';
		const zip = new JSZip();

		// Faz o merge das páginas duplicadas e gera os arquivos individuais
		for (const [nome, indices] of Object.entries(funcionarioPaginas)) {
			const novoPdf = await PDFLib.PDFDocument.create();

			// Copia o array de páginas mapeadas daquele funcionário (se tiver 1, 2 ou mais)
			const paginasCopiadas = await novoPdf.copyPages(pdfDocParaCorte, indices);
			paginasCopiadas.forEach((pag) => novoPdf.addPage(pag));

			const pdfBytes = await novoPdf.save();
			const nomeArquivo = `${nome} - Recibo.pdf`;
			zip.file(nomeArquivo, pdfBytes);
		}

		statusDiv.innerText = 'Iniciando o download do arquivo ZIP...';

		const zipBlob = await zip.generateAsync({ type: 'blob' });
		const link = document.createElement('a');
		link.href = URL.createObjectURL(zipBlob);
		link.download = 'Recibos_Separados.zip';
		link.click();

		statusDiv.className = '';
		statusDiv.innerText =
			'Sucesso! Todos os recibos foram processados, agrupados e baixados no ZIP.';
	} catch (error) {
		console.error('Erro detalhado do processamento:', error);
		statusDiv.className = '';
		statusDiv.innerText =
			'Ocorreu um erro no processamento. Veja os detalhes no console do desenvolvedor (F12).';
	}
}

/**
 * Nova lógica cirúrgica baseada no Diagnóstico Real
 */
function extrairNomeBaseadoNoDiagnostico(texto) {
	// 1. Remove múltiplos espaços repetidos deixando apenas espaços simples
	const textoLimpo = texto.replace(/\s+/g, ' ');

	// 2. Procuramos pelo padrão exato do seu PDF: "Código <NOME DO FUNCIONARIO> Nome do Funcionário"
	// Esta Regex diz: Ache "Código", ignore números e espaços iniciais, capture letras maiúsculas e espaços até a frase "Nome do Funcionário"
	const regexAlvo = /Código\s+\d*\s*([A-ZÀ-Ú\s]+?)\s+Nome do Funcionário/;
	const match = textoLimpo.match(regexAlvo);

	if (match && match[1]) {
		// Remove espaços duplicados que o PDF deixa no meio do nome do funcionário
		let nomeLimpo = match[1].replace(/\s+/g, ' ').trim();

		if (nomeLimpo.length > 3) {
			return nomeLimpo;
		}
	}
	return null;
}
