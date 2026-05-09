import {
    characters,
    this_chid,
    eventSource,
    event_types,
    getRequestHeaders,
    getThumbnailUrl,
    selectCharacterById,
    getPastCharacterChats,
    openCharacterChat,
} from '../../../../script.js';
import { callGenericPopup, POPUP_TYPE } from '../../../popup.js';

const MODULE = 'characterSwitcher';


async function readChatFile(characterAvatar, chatName) {
    const charObj = characters.find(c => c.avatar === characterAvatar);
    const res = await fetch('/api/chats/get', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({
            ch_name: charObj?.name,
            file_name: chatName.replace('.jsonl', ''),
            avatar_url: characterAvatar,
        }),
    });
    if (!res.ok) throw new Error(`get chat: ${res.status}`);
    return res.json();
}

async function saveChatFile(targetChid, chatName, chatArray) {
    const res = await fetch('/api/chats/save', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({
            ch_name: characters[targetChid].name,
            file_name: chatName.replace('.jsonl', ''),
            chat: chatArray,
            avatar_url: characters[targetChid].avatar,
            force: true,
        }),
    });
    if (!res.ok) throw new Error(`save chat: ${res.status}`);
    return res.json();
}

async function deleteChatFile(characterAvatar, chatName) {
    const res = await fetch('/api/chats/delete', {
        method: 'POST',
        headers: getRequestHeaders(),
        body: JSON.stringify({
            chatfile: chatName.endsWith('.jsonl') ? chatName : `${chatName}.jsonl`,
            avatar_url: characterAvatar,
        }),
    });
    if (!res.ok) console.warn('[CS] delete old chat failed:', res.status);
}


async function performSwap(targetAvatar) {
    const sourceChid = this_chid;
    const sourceChar = characters[sourceChid];
    if (!sourceChar) {
        toastr.error('Нет активного персонажа.');
        return;
    }
    if (sourceChar.avatar === targetAvatar) {
        toastr.info('Этот персонаж уже активен.');
        return;
    }

    const targetChid = characters.findIndex(c => c.avatar === targetAvatar);
    if (targetChid < 0) {
        toastr.error('Целевой персонаж не найден.');
        return;
    }

    const chatId = sourceChar.chat;
    if (!chatId) {
        toastr.error('У текущего персонажа нет открытого чата.');
        return;
    }

    const targetChar = characters[targetChid];

    try {
        const targetChats = await getPastCharacterChats(targetChid);
        if (Array.isArray(targetChats) && targetChats.some(c => (c.file_name || '').replace('.jsonl', '') === chatId)) {
            const ok = await callGenericPopup(
                `У <b>${targetChar.name}</b> уже есть чат <code>${chatId}</code>. Перезаписать?`,
                POPUP_TYPE.CONFIRM,
            );
            if (!ok) return;
        }
    } catch (e) {
        console.warn('[CS] не смог проверить чаты у цели:', e);
    }

    toastr.info(`Переезжаем чат к ${targetChar.name}…`);

    try {
        const chatArray = await readChatFile(sourceChar.avatar, chatId);
        await saveChatFile(targetChid, chatId, chatArray);
        await deleteChatFile(sourceChar.avatar, chatId);

        await selectCharacterById(targetChid);
        await openCharacterChat(chatId);

        toastr.success(`Теперь ты с ${targetChar.name}.`);
    } catch (e) {
        console.error('[CS] swap failed:', e);
        toastr.error(`Ошибка: ${e.message}`);
    }
}


function buildPickerHtml() {
    const currentAvatar = characters[this_chid]?.avatar;
    const sorted = [...characters].sort((a, b) =>
        (a.name || '').localeCompare(b.name || '', 'ru', { sensitivity: 'base' }),
    );

    const items = sorted.map(c => {
        const active = c.avatar === currentAvatar;
        const name = (c.name || 'Без имени').replace(/</g, '&lt;');
        const thumb = getThumbnailUrl('avatar', c.avatar);
        return `
        <div class="cs-item ${active ? 'cs-item-active' : ''}" data-avatar="${c.avatar}">
            <img class="cs-avatar" src="${thumb}" loading="lazy" alt="">
            <span class="cs-name">${name}</span>
            ${active ? '<i class="fa-solid fa-circle-check cs-check"></i>' : ''}
        </div>`;
    }).join('');

    return `
    <div class="cs-picker">
        <h3 class="cs-title">Сменить персонажа</h3>
        <input type="text" class="cs-search text_pole" placeholder="Поиск…">
        <div class="cs-list">${items}</div>
        <small class="cs-hint">Чат переедет к новому персонажу. История сохранится, подтянется его лорбук.</small>
    </div>`;
}

async function openPicker() {
    if (this_chid === undefined || this_chid === null || !characters[this_chid]) {
        toastr.warning('Сначала открой какой-нибудь чат.');
        return;
    }

    const html = buildPickerHtml();
    const popupPromise = callGenericPopup(html, POPUP_TYPE.DISPLAY, '', { allowVerticalScrolling: true });

    setTimeout(() => {
        const $search = $('.cs-picker .cs-search');
        const $items = $('.cs-picker .cs-item');

        $search.trigger('focus').on('input', function () {
            const q = this.value.trim().toLowerCase();
            $items.each(function () {
                const name = $(this).find('.cs-name').text().toLowerCase();
                $(this).toggle(!q || name.includes(q));
            });
        });

        $items.on('click', async function () {
            if ($(this).hasClass('cs-item-active')) return;
            const avatar = $(this).data('avatar');
            $('#dialogue_popup_ok').trigger('click');
            $('.popup-button-ok').trigger('click');
            await performSwap(avatar);
        });
    }, 50);

    await popupPromise;
}


/**
 * Универсальный поиск контейнера меню магии.
 * В разных версиях/темах ST контейнер называется по-разному, поэтому ищем
 * сначала по известным id, потом — по якорным пунктам ("Авторские заметки",
 * "Перевоплощение" и т.п.) и берём их прямого родителя.
 */
function findWandMenu() {
    // 1. известные id
    const byId = document.querySelector('#extensionsMenu, #extensions_menu, #wand_menu, #wandMenu');
    if (byId) return byId;

    // 2. ищем по тексту якорных пунктов меню магии и берём родителя
    const anchors = ['Авторские заметки', "Author's Note", 'CFG Scale', 'Перевоплощение', 'Impersonate', 'Продолжить', 'Continue'];
    const allItems = document.querySelectorAll('div.list-group-item, li.list-group-item, [class*="extensionsMenu"]');
    for (const el of allItems) {
        const text = (el.textContent || '').trim();
        if (anchors.some(a => text === a || text.startsWith(a))) {
            const parent = el.parentElement;
            if (parent && parent.children.length >= 3) return parent;
        }
    }

    // 3. fallback: видимый sibling рядом с #options_button
    const optBtn = document.getElementById('options_button');
    if (optBtn) {
        // ищем у родителя или соседних узлов список с >=3 пунктов
        const candidates = [optBtn.parentElement, optBtn.nextElementSibling, optBtn.previousElementSibling]
            .filter(Boolean);
        for (const c of candidates) {
            const list = c.querySelector?.('.list-group, ul, .extensionsMenu');
            if (list && list.children.length >= 3) return list;
        }
    }
    return null;
}

function injectWandMenuItem() {
    const menu = findWandMenu();
    if (!menu) return false;
    if (menu.querySelector('#cs_wand_item')) return true;

    const $item = $(`
        <div id="cs_wand_item" class="list-group-item flex-container flexGap5 interactable" tabindex="0" title="Сменить персонажа в текущем чате">
            <div class="fa-solid fa-people-arrows extensionsMenuExtensionButton"></div>
            <span>Сменить персонажа</span>
        </div>
    `);
    $item.on('click', openPicker);
    menu.appendChild($item[0]);
    console.log('[CS] menu item injected into', menu.id || menu.className);
    return true;
}

jQuery(async () => {
    const tryInject = () => injectWandMenuItem();

    tryInject();
    eventSource.on(event_types.APP_READY, tryInject);
    eventSource.on(event_types.CHAT_CHANGED, tryInject);

    // Главная страховка: следим за DOM. Когда меню магии появляется/пересоздаётся —
    // переинжектим. Останавливать observer не нужно, он дешёвый.
    const observer = new MutationObserver(() => {
        if (!document.querySelector('#cs_wand_item')) tryInject();
    });
    observer.observe(document.body, { childList: true, subtree: true });

    let attempts = 0;
    const iv = setInterval(() => {
        if (tryInject() || ++attempts > 40) clearInterval(iv);
    }, 500);

    console.log(`[${MODULE}] loaded`);
});
