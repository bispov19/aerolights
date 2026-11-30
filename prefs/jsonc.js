// AeroLights
// Copyright (c) 2026 Vinícius de Souza Bispo
// SPDX-License-Identifier: LicenseRef-MIT-Attribution
// see LICENSE file
//
// jsonc.js — muda UMA chave de um settings.json sem tocar no resto do texto.
//
// O settings.json do VS Code é JSONC: tem comentários, vírgulas sobrando e,
// às vezes, erros que o VS Code tolera. Reescrevê-lo com JSON.parse/stringify
// apagaria tudo isso; aqui só trocamos o trecho da chave.

/** Fim da string que começa em `i` (posição depois da aspa final). */
function skipString(text, i) {
    for (i++; i < text.length; i++) {
        if (text[i] === '\\')
            i++;
        else if (text[i] === '"')
            return i + 1;
    }
    return text.length;
}

function skipBlank(text, i) {
    for (;;) {
        while (i < text.length && /\s/.test(text[i]))
            i++;
        if (text.startsWith('//', i)) {
            const end = text.indexOf('\n', i);
            i = end < 0 ? text.length : end;
        } else if (text.startsWith('/*', i)) {
            const end = text.indexOf('*/', i);
            i = end < 0 ? text.length : end + 2;
        } else {
            return i;
        }
    }
}

/** Posições da abertura do objeto e da chave pedida (só no primeiro nível). */
function scan(text, key) {
    let i = skipBlank(text, 0);
    if (text[i] !== '{')
        return null;
    const open = i;
    let depth = 0;
    let found = null;
    while (i < text.length) {
        i = skipBlank(text, i);
        const ch = text[i];
        if (ch === undefined)
            break;
        if (ch === '"') {
            const start = i;
            i = skipString(text, i);
            const colon = skipBlank(text, i);
            if (depth === 1 && text[colon] === ':' &&
                text.slice(start + 1, i - 1) === key) {
                const value = skipBlank(text, colon + 1);
                let end = value;
                if (text[value] === '"') {
                    end = skipString(text, value);
                } else {
                    while (end < text.length && !/[,}\]\s]/.test(text[end]))
                        end++;
                }
                // O último vale, como no VS Code.
                found = {start, value, end};
            }
            continue;
        }
        if (ch === '{' || ch === '[') {
            depth++;
        } else if (ch === '}' || ch === ']') {
            depth--;
            if (depth === 0)
                break;
        }
        i++;
    }
    return {open, found};
}

/** @returns {string|null} o valor como está escrito no arquivo */
export function getRaw(text, key) {
    const found = scan(text, key)?.found;
    return found ? text.slice(found.value, found.end) : null;
}

/** Põe `raw` (JSON já escrito) na chave. Lança erro se não for um objeto. */
export function setRaw(text, key, raw) {
    if (!text.trim())
        return `{\n  "${key}": ${raw}\n}\n`;
    const result = scan(text, key);
    if (!result)
        throw new Error('o arquivo não começa com um objeto JSON');
    const {open, found} = result;
    if (found)
        return text.slice(0, found.value) + raw + text.slice(found.end);
    const next = text[skipBlank(text, open + 1)];
    const comma = next === '}' || next === undefined ? '' : ',';
    return `${text.slice(0, open + 1)}\n  "${key}": ${raw}${comma}${text.slice(open + 1)}`;
}

/** Tira a chave que o setRaw() inseriu. */
export function removeKey(text, key) {
    const found = scan(text, key)?.found;
    if (!found)
        return text;
    let start = found.start;
    while (start > 0 && /[ \t]/.test(text[start - 1]))
        start--;
    if (text[start - 1] === '\n')
        start--;
    let end = found.end;
    const comma = skipBlank(text, end);
    if (text[comma] === ',')
        end = comma + 1;
    return text.slice(0, start) + text.slice(end);
}
