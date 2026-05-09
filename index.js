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
            // Закрываем попап (унифицированный селектор для разных версий ST)
            $('#dialogue_popup_ok').trigger('click');
            $('.popup-button-ok').trigger('click');
            await performSwap(avatar);
        });
    }, 50);

    await popupPromise;
}


function injectWandMenuItem() {
    const $menu = $('#extensionsMenu');
    if (!$menu.length) return false;
    if ($menu.find('#cs_wand_item').length) return true;

    const $item = $(`
        <div id="cs_wand_item" class="list-group-item flex-container flexGap5 interactable" tabindex="0" title="Сменить персонажа в текущем чате">
            <div class="fa-solid fa-people-arrows extensionsMenuExtensionButton"></div>
            <span>Сменить персонажа</span>
        </div>
    `);
    $item.on('click', openPicker);
    $menu.append($item);
    return true;
}

jQuery(async () => {
    const tryInject = () => injectWandMenuItem();
    tryInject();
    eventSource.on(event_types.APP_READY, tryInject);
    eventSource.on(event_types.CHAT_CHANGED, tryInject);

    let attempts = 0;
    const iv = setInterval(() => {
        if (tryInject() || ++attempts > 20) clearInterval(iv);
    }, 500);

    console.log(`[${MODULE}] loaded`);
});
