const pdfjsLib = window['pdfjs-dist/build/pdf'];
pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

let isSync = true;
let selectedEnglishWord = null;
let badgeToMove = null; // Stocke le badge qu'on veut déplacer
let lexicon = JSON.parse(localStorage.getItem('lingoSync_lexicon')) || [];

// 1. IMPORT PDF
async function handleImport(event, targetId) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async function() {
        const typedarray = new Uint8Array(this.result);
        const pdf = await pdfjsLib.getDocument(typedarray).promise;
        let htmlOutput = "";

        for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const textContent = await page.getTextContent();
            
            // Badge de page avec ID unique
            const pageBadge = `<span class="page-title" onclick="prepareMoveBadge(this, event)" id="badge-${targetId}-${i}" contenteditable="true">PAGE ${i}</span>`;
            
            const pageText = textContent.items.map(item => {
                return item.str.split(' ').map(word => 
                    `<span class="word" onclick="handleWordClick(this, '${targetId}', event)">${word}</span>`
                ).join(' ');
            }).join('<br>');
            
            htmlOutput += `<div class="pdf-page" data-page="${i}">${pageBadge}${pageText}</div>`;
        }
        document.getElementById(targetId).innerHTML = htmlOutput;
    };
    reader.readAsArrayBuffer(file);
}

document.getElementById('import-en').addEventListener('change', (e) => handleImport(e, 'content-en'));
document.getElementById('import-fr').addEventListener('change', (e) => handleImport(e, 'content-fr'));

// 2. NOUVELLE LOGIQUE DE DÉPLACEMENT (CLIC -> CLIC)
function prepareMoveBadge(badge, event) {
    event.stopPropagation();
    if (badgeToMove) badgeToMove.classList.remove('moving');
    
    badgeToMove = badge;
    badge.classList.add('moving');
}

function handleWordClick(el, targetId, event) {
    event.stopPropagation();

    // SI on est en train de déplacer un badge
    if (badgeToMove) {
        el.parentNode.insertBefore(badgeToMove, el);
        badgeToMove.classList.remove('moving');
        badgeToMove = null;
        return;
    }

    // SINON : Logique de sélection standard
    if (el.classList.contains('highlight-en') || el.classList.contains('highlight-fr')) {
        el.classList.remove('highlight-en', 'highlight-fr');
        if (targetId === 'content-en') selectedEnglishWord = null;
        return;
    }

    if (targetId === 'content-en') {
        if (selectedEnglishWord) selectedEnglishWord.classList.remove('highlight-en');
        selectedEnglishWord = el;
        el.classList.add('highlight-en');
    } else if (targetId === 'content-fr' && selectedEnglishWord) {
        el.classList.add('highlight-fr');
        saveToLexicon(selectedEnglishWord.innerText);
        selectedEnglishWord = null;
    }
}

// 3. EXPORTATION CORRIGÉE

// --- 1. EXPORTATION TEXTE RÉEL (MODE IMPRESSION) ---
function exportPages() {
    const start = parseInt(document.getElementById('page-start').value);
    const end = parseInt(document.getElementById('page-end').value);
    
    if (!start || !end) return alert("Indiquez les pages à imprimer.");

    // On crée une fenêtre d'impression temporaire
    const printWindow = window.open('', '_blank');
    const style = document.querySelector('link[rel="stylesheet"]').outerHTML;
    
    let content = "";
    for (let i = start; i <= end; i++) {
        const pEn = document.querySelector(`#content-en [data-page="${i}"]`)?.cloneNode(true);
        const pFr = document.querySelector(`#content-fr [data-page="${i}"]`)?.cloneNode(true);
        
        if (pEn && pFr) {
            // Nettoyage des boutons d'ajustement pour l'impression
            pEn.querySelectorAll('.btn-spacer, .page-header').forEach(el => el.remove());
            pFr.querySelectorAll('.btn-spacer, .page-header').forEach(el => el.remove());

            content += `
                <div class="print-row" style="display:flex; gap:20px; page-break-inside:avoid; margin-bottom:30px; border-bottom:1px solid #eee; padding-bottom:20px;">
                    <div style="flex:1; border:1px solid #ccc; padding:15px; border-radius:15px;">${pEn.innerHTML}</div>
                    <div style="flex:1; border:1px solid #ccc; padding:15px; border-radius:15px;">${pFr.innerHTML}</div>
                </div>`;
        }
    }

    printWindow.document.write(`
        <html>
            <head><title>LingoSync Export</title>${style}</head>
            <body style="background:white; padding:20px;">
                <h1 style="text-align:center; color:#6750A4;">LingoSync - Session de Révision</h1>
                ${content}
            </body>
        </html>
    `);
    
    printWindow.document.close();
    printWindow.focus();
    // Petit délai pour laisser le style charger avant d'ouvrir la boîte de dialogue PDF
    setTimeout(() => {
        printWindow.print();
        printWindow.close();
    }, 500);
}

// --- 2. IMPORT / EXPORT DU LEXIQUE (JSON) ---
function exportLexiconJSON() {
    if (lexicon.length === 0) return alert("Le lexique est vide.");
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(lexicon));
    const downloadAnchorNode = document.createElement('a');
    downloadAnchorNode.setAttribute("href", dataStr);
    downloadAnchorNode.setAttribute("download", "mon_lexique_lingosync.json");
    document.body.appendChild(downloadAnchorNode);
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
}

function importLexiconJSON(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = function(e) {
        try {
            const imported = JSON.parse(e.target.result);
            if (Array.isArray(imported)) {
                // Fusionne avec l'existant et retire les doublons
                lexicon = [...new Set([...lexicon, ...imported])];
                lexicon.sort((a, b) => a.localeCompare(b));
                localStorage.setItem('lingoSync_lexicon', JSON.stringify(lexicon));
                updateLexiconUI();
                alert("Lexique importé avec succès !");
            }
        } catch (err) {
            alert("Erreur lors de la lecture du fichier lexique.");
        }
    };
    reader.readAsText(file);
}

// 4. AUTRES FONCTIONS (SYNC, LEXIQUE, TABS)
const paneEn = document.getElementById('pane-en');
const paneFr = document.getElementById('pane-fr');

function toggleSync() {
    isSync = !isSync;
    document.getElementById('sync-toggle').innerText = `Sync: ${isSync ? 'ON' : 'OFF'}`;
}

paneEn.addEventListener('scroll', () => { if(isSync) paneFr.scrollTop = paneEn.scrollTop; });
paneFr.addEventListener('scroll', () => { if(isSync) paneEn.scrollTop = paneFr.scrollTop; });

function saveToLexicon(word) {
    const cleanWord = word.replace(/[.,/#!$%^&*;:{}=\-_`~()]/g,"").trim();
    if (cleanWord && !lexicon.includes(cleanWord)) {
        lexicon.push(cleanWord);
        lexicon.sort((a, b) => a.localeCompare(b));
        localStorage.setItem('lingoSync_lexicon', JSON.stringify(lexicon));
        updateLexiconUI();
    }
}

function updateLexiconUI() {
    const list = document.getElementById('lexicon-list');
    let html = "";
    
    // On crée des paires de mots pour faire les deux colonnes
    for (let i = 0; i < lexicon.length; i += 2) {
        const word1 = lexicon[i];
        const word2 = lexicon[i + 1] || ""; // S'il n'y a pas de mot pair
        
        html += `
            <tr>
                <td><strong>${word1}</strong></td>
                <td><button onclick="removeWord('${word1}')" class="del-x">✕</button></td>
                <td class="sep"><strong>${word2}</strong></td>
                <td>${word2 ? `<button onclick="removeWord('${word2}')" class="del-x">✕</button>` : ""}</td>
            </tr>
        `;
    }
    list.innerHTML = html || "<tr><td colspan='4' style='text-align:center'>Lexique vide</td></tr>";
}

// Exportation vers un fichier JSON (pour sauvegarde)
function exportLexiconJSON() {
    if (lexicon.length === 0) return alert("Lexique vide !");
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(lexicon));
    const link = document.createElement('a');
    link.href = dataStr;
    link.download = "LingoSync_Lexique.json";
    link.click();
}

// Chargement depuis un fichier JSON
function importLexiconJSON(event) {
    const reader = new FileReader();
    reader.onload = function(e) {
        const imported = JSON.parse(e.target.result);
        lexicon = [...new Set([...lexicon, ...imported])].sort();
        localStorage.setItem('lingoSync_lexicon', JSON.stringify(lexicon));
        updateLexiconUI();
    };
    reader.readAsText(event.target.files[0]);
}

// Impression du Lexique uniquement
function printLexicon() {
    const printWindow = window.open('', '_blank');
    let listItems = lexicon.map(w => `<li>${w}</li>`).join('');
    
    printWindow.document.write(`
        <html><head><title>Lexique</title></head>
        <body style="font-family:sans-serif; padding:40px;">
            <h1 style="color:#6750A4">Mon Lexique de Lecture</h1>
            <ul style="column-count: 3; list-style-type: square;">${listItems}</ul>
        </body></html>
    `);
    printWindow.document.close();
    printWindow.print();
}

function removeWord(w) {
    lexicon = lexicon.filter(item => item !== w);
    localStorage.setItem('lingoSync_lexicon', JSON.stringify(lexicon));
    updateLexiconUI();
}

function clearAllTexts() {
    if(confirm("Voulez-vous vider les textes ?")) {
        document.getElementById('content-en').innerHTML = '<p class="placeholder">Chargez un PDF anglais...</p>';
        document.getElementById('content-fr').innerHTML = '<p class="placeholder">Chargez un PDF français...</p>';
    }
}

function clearLexicon() {
    if(confirm("Vider tout le lexique ?")) {
        lexicon = [];
        localStorage.removeItem('lingoSync_lexicon');
        updateLexiconUI();
    }
}

function showTab(id, btn) {
    // Masquer tous les contenus
    const contents = document.querySelectorAll('.tab-content');
    contents.forEach(content => {
        content.classList.remove('active');
    });

    // Désactiver tous les boutons
    const buttons = document.querySelectorAll('.tab-btn');
    buttons.forEach(b => {
        b.classList.remove('active');
    });

    // Activer l'onglet choisi
    const target = document.getElementById(id + '-tab');
    if (target) {
        target.classList.add('active');
    }
    btn.classList.add('active');
}

window.onload = updateLexiconUI;