/* ================================================================
   backup.js — IndAguaLirios v2.9.4 — Segurança Total (Nível Industrial)
   Sistema de Snapshots Automáticos (Caixa Preta) + Envio JSON Telegram
   ================================================================ */

/**
 * BackupManager — módulo responsável por:
 *  1. Salvar snapshots silenciosos do banco após eventos críticos
 *  2. Rotacionar snapshots mantendo apenas os últimos 10 dias
 *  3. Gerar JSON completo do banco para envio via Telegram no fechamento
 */
const BackupManager = (function () {
  'use strict';

  const SNAPSHOT_STORE = 'backup_snapshots';
  const MAX_DAYS = 10;

  /* ---------- helpers ---------- */

  /** Retorna a data de hoje no formato YYYY-MM-DD */
  function todayKey() {
    return new Date().toISOString().slice(0, 10);
  }

  /** Converte IDBRequest em Promise */
  function _req(request) {
    return new Promise(function (resolve, reject) {
      request.onsuccess = function () { resolve(request.result); };
      request.onerror   = function () { reject(request.error); };
    });
  }

  /** Converte IDBTransaction em Promise */
  function _tx(transaction) {
    return new Promise(function (resolve, reject) {
      transaction.oncomplete = function () { resolve(); };
      transaction.onerror    = function () { reject(transaction.error); };
      transaction.onabort    = function () { reject(transaction.error || new Error('Transação abortada.')); };
    });
  }

  /* ---------- core ---------- */

  /**
   * Coleta TODOS os dados do IndexedDB de forma dinâmica.
   * Percorre db.objectStoreNames para incluir automaticamente qualquer
   * store presente no banco — inclusive stores adicionadas no futuro.
   * Retorna um objeto { storeName: [...registros], ... }
   *
   * @param {IDBDatabase} database
   * @param {Array<string>} [excludeStores] — stores a excluir da coleta
   * @returns {Promise<Object>}
   */
  async function _collectAllData(database, excludeStores) {
    var skip = excludeStores || [];
    var allStores = Array.from(database.objectStoreNames);
    var payload = {};
    for (var i = 0; i < allStores.length; i++) {
      var storeName = allStores[i];
      if (skip.indexOf(storeName) !== -1) continue;
      try {
        var tx = database.transaction(storeName, 'readonly');
        var items = await _req(tx.objectStore(storeName).getAll());
        payload[storeName] = items;
      } catch (e) {
        console.warn('[BackupManager] Erro ao ler store "' + storeName + '":', e.message);
        payload[storeName] = [];
      }
    }
    return payload;
  }

  /**
   * Salva um snapshot silencioso (caixa preta).
   * Agrupa por dia — se já existe snapshot do dia, sobrescreve.
   * Aplica rotação: mantém apenas os últimos MAX_DAYS dias.
   *
   * @param {IDBDatabase} database — referência ao banco aberto
   * @param {string} evento — descrição do evento que disparou o snapshot
   */
  async function salvarSnapshot(database, evento) {
    try {
      if (!database || !database.objectStoreNames.contains(SNAPSHOT_STORE)) {
        console.warn('[BackupManager] Store backup_snapshots não encontrada. Snapshot ignorado.');
        return;
      }

      var dados = await _collectAllData(database, [SNAPSHOT_STORE]);
      var dia = todayKey();
      var agora = new Date().toISOString();

      var snapshot = {
        id: dia,                 /* chave = data do dia (sobrescreve se repetir) */
        data: dia,
        evento: evento,
        criadoEm: agora,
        payload: dados
      };

      /* Gravar snapshot do dia */
      var txWrite = database.transaction(SNAPSHOT_STORE, 'readwrite');
      txWrite.objectStore(SNAPSHOT_STORE).put(snapshot);
      await _tx(txWrite);

      /* Rotação: remover dias excedentes */
      await _rotacionar(database);

      console.log('[BackupManager] Snapshot salvo:', dia, '| Evento:', evento);
    } catch (err) {
      console.error('[BackupManager] Erro ao salvar snapshot:', err);
    }
  }

  /**
   * Remove snapshots mais antigos que MAX_DAYS dias.
   */
  async function _rotacionar(database) {
    try {
      var txRead = database.transaction(SNAPSHOT_STORE, 'readonly');
      var todos = await _req(txRead.objectStore(SNAPSHOT_STORE).getAll());

      if (todos.length <= MAX_DAYS) return;

      /* Ordenar por data ascendente */
      todos.sort(function (a, b) { return a.data.localeCompare(b.data); });

      var excedentes = todos.slice(0, todos.length - MAX_DAYS);

      var txDel = database.transaction(SNAPSHOT_STORE, 'readwrite');
      var store = txDel.objectStore(SNAPSHOT_STORE);
      for (var i = 0; i < excedentes.length; i++) {
        store.delete(excedentes[i].id);
      }
      await _tx(txDel);

      console.log('[BackupManager] Rotação: removidos', excedentes.length, 'snapshot(s) antigo(s).');
    } catch (err) {
      console.error('[BackupManager] Erro na rotação:', err);
    }
  }

  /**
   * Gera o JSON completo do banco para envio no fechamento de caixa.
   * Exclui a store backup_snapshots para evitar payload recursivo/enorme.
   * Retorna um Blob application/json.
   *
   * @param {IDBDatabase} database
   * @returns {Promise<Blob>}
   */
  async function gerarJSONCompleto(database) {
    var dados = await _collectAllData(database, [SNAPSHOT_STORE]);
    dados._meta = {
      versao: '2.9.4',
      geradoEm: new Date().toISOString(),
      origem: 'fechamento_caixa'
    };
    var jsonStr = JSON.stringify(dados, null, 2);
    return new Blob([jsonStr], { type: 'application/json' });
  }

  /**
   * Envia o arquivo JSON completo como documento via Telegram Bot API (sendDocument).
   * Faz envio duplo independente para chatId1 (Fábrica) e chatId2 (Pessoal).
   *
   * @param {IDBDatabase} database
   * @param {string} token — Bot token do Telegram
   * @param {string} chatId1 — ChatID Fábrica
   * @param {string} chatId2 — ChatID Pessoal
   */
  async function enviarJSONTelegram(database, token, chatId1, chatId2) {
    try {
      if (!token) {
        console.log('[BackupManager] Token Telegram não configurado. Envio de JSON cancelado.');
        return;
      }
      if (!chatId1 && !chatId2) {
        console.log('[BackupManager] Nenhum ChatID configurado. Envio de JSON cancelado.');
        return;
      }

      var blob = await gerarJSONCompleto(database);
      var hoje = todayKey();
      var filename = _buildFilename();
      var caption = '🔒 Backup completo — Fechamento ' + hoje + ' — IndAguaLirios v2.9.4';

      var envios = [];

      if (chatId1) {
        envios.push(_enviarDocumento(token, chatId1, blob, filename, caption));
      }
      if (chatId2) {
        envios.push(_enviarDocumento(token, chatId2, blob, filename, caption));
      }

      await Promise.allSettled(envios);
      console.log('[BackupManager] Envio de JSON via Telegram concluído.');
    } catch (err) {
      console.error('[BackupManager] Erro ao enviar JSON via Telegram:', err);
    }
  }

  /**
   * Monta o nome do arquivo de backup com carimbo de data e hora local.
   * Formato: backup_agualirios_YYYY-MM-DD_HHhMM.json
   *
   * @returns {string}
   */
  function _buildFilename() {
    var now = new Date();
    var yyyy = now.getFullYear();
    var mm   = String(now.getMonth() + 1).padStart(2, '0');
    var dd   = String(now.getDate()).padStart(2, '0');
    var hh   = String(now.getHours()).padStart(2, '0');
    var min  = String(now.getMinutes()).padStart(2, '0');
    return 'backup_agualirios_' + yyyy + '-' + mm + '-' + dd + '_' + hh + 'h' + min + '.json';
  }

  /**
   * Envia um documento para um chat específico via Telegram Bot API sendDocument.
   */
  async function _enviarDocumento(token, chatId, blob, filename, caption) {
    try {
      var formData = new FormData();
      formData.append('chat_id', chatId);
      formData.append('document', blob, filename);
      formData.append('caption', caption);

      var url = 'https://api.telegram.org/bot' + token + '/sendDocument';
      var resp = await fetch(url, { method: 'POST', body: formData });

      if (resp.ok) {
        console.log('[BackupManager] Documento enviado para chat', chatId);
      } else {
        var errBody = await resp.text().catch(function () { return ''; });
        console.warn('[BackupManager] Erro HTTP ao enviar documento para', chatId, ':', resp.status, errBody);
      }
    } catch (e) {
      console.error('[BackupManager] Exceção ao enviar documento para', chatId, ':', e.message);
    }
  }

  /* ---------- API pública ---------- */
  return {
    salvarSnapshot: salvarSnapshot,
    gerarJSONCompleto: gerarJSONCompleto,
    enviarJSONTelegram: enviarJSONTelegram,
    SNAPSHOT_STORE: SNAPSHOT_STORE
  };

})();
