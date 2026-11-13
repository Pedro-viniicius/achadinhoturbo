// A frase da linha da extensão em Conexões → Mercado Livre (textoEstadoML, pura, em public/conexoes.js): o resultado
// da última leitura de produto pela extensão (CA4 do erro da leitura do ML).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fonte = fs.readFileSync(path.join(RAIZ, 'public', 'conexoes.js'), 'utf8');
const ctx = { dataHora: (t) => `dia-${t}`, console };
vm.createContext(ctx);
vm.runInContext(`${fonte}\n;globalThis.__x = { textoEstadoML };`, ctx);
const { textoEstadoML } = ctx.__x;

const base = { online: true, lastOkAt: 0, lastError: '', produtoLastOkAt: 0, produtoLastError: '', produtoLastErrorAt: 0 };

test('conectada com erro de leitura: a frase diz que a conferência não deu certo e o que a extensão informou', () => {
  const e = { ...base, lastOkAt: 10, produtoLastError: 'a página do produto respondeu HTTP 500', produtoLastErrorAt: 20 };
  assert.equal(textoEstadoML(e, false),
    'Extensão conectada. Último link gerado em dia-10. A última conferência de preço e estoque (dia-20) não deu certo. Motivo: a página do produto respondeu HTTP 500.');
});

test('desconectada com a última leitura certa: a frase da leitura entra depois do aviso de desconexão', () => {
  const e = { ...base, online: false, produtoLastOkAt: 30 };
  assert.equal(textoEstadoML(e, false),
    'Extensão desconectada. Abra o Chrome com a extensão instalada e logado na Central de Afiliados. Última leitura de produto pela extensão em dia-30.');
});

test('erro do link e erro de leitura juntos: os dois aparecem, nessa ordem; o erro de leitura esconde a leitura certa anterior', () => {
  const e = { ...base, lastError: 'a Central caiu', produtoLastOkAt: 5, produtoLastError: 'não consegui abrir a página', produtoLastErrorAt: 40 };
  assert.equal(textoEstadoML(e, false),
    'Extensão conectada. Nenhum link gerado ainda. Último erro: a Central caiu. A última conferência de preço e estoque (dia-40) não deu certo. Motivo: não consegui abrir a página.');
});

test('modo direto: nada da leitura de produto aparece; sem leitura nenhuma, a frase é a de antes', () => {
  const e = { ...base, produtoLastError: 'x', produtoLastErrorAt: 1 };
  assert.equal(textoEstadoML(e, true), 'Modo direto ligado em Ajustes: os links saem sem etiqueta e não geram comissão.');
  assert.equal(textoEstadoML({ ...base }, false), 'Extensão conectada. Nenhum link gerado ainda.');
});
