import { characters, this_chid, eventSource, event_types } from '../../../../script.js';
import { SlashCommandParser } from '../../../slash-commands/SlashCommandParser.js';

const MODULE = 'characterSwitcher';

async function switchTo(avatar) {
    if (!avatar) return;
    try {
        await SlashCommandParser.commands['go'].callback({}, avatar);
    } catch (e) {
        console.error('[CharacterSwitcher] switch failed:', e);
        toastr.error('Не удалось переключить персонажа. Смотри консоль.');
    }
}

function buildOptions() {
    if (!Array.isArray(characters)) return '';
    const sorted = [...characters].sort((a, b) =>
        (a.name || '').localeCompare(b.name || '', 'ru', { sensitivity: 'base' })
    );
    const currentAvatar = characters[this_chid]?.avatar;
    return sorted.map(c => {
        const selected = c.avatar === currentAvatar ? ' selected' : '';
        const name = (c.name || 'Без имени').replace(/</g, '&lt;');
        return `<option value="${c.avatar}"${selected}>${name}</option>`;
    }).join('');
}

function refreshDropdown() {
    const $sel = $('#cs_select');
    if (!$sel.length) return;
    $sel.html(buildOptions());
}

function renderPanel() {
    const html = `
    <div id="character_switcher" class="cs-panel">
        <div class="inline-drawer">
            <div class="inline-drawer-toggle inline-drawer-header">
                <b>Character Switcher</b>
                <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div class="inline-drawer-content">
                <div class="cs-row">
                    <select id="cs_select" class="cs-select"></select>
                    <button id="cs_go" class="cs-btn menu_button" title="Переключиться">
                        <i class="fa-solid fa-arrow-right-arrow-left"></i>
                    </button>
                </div>
                <small class="cs-hint">История чата сохраняется. Лорбук подтянется из новой карточки.</small>
            </div>
        </div>
    </div>`;

    $('#extensions_settings2').append(html);
    refreshDropdown();

    $(document).on('click', '#cs_go', async () => {
        const avatar = $('#cs_select').val();
        if (!avatar) return;
        const cur = characters[this_chid]?.avatar;
        if (avatar === cur) {
            toastr.info('Этот персонаж уже активен.');
            return;
        }
        await switchTo(avatar);
    });
}

jQuery(async () => {
    renderPanel();

    eventSource.on(event_types.CHARACTER_EDITED, refreshDropdown);
    eventSource.on(event_types.CHARACTER_DELETED, refreshDropdown);
    eventSource.on(event_types.CHAT_CHANGED, refreshDropdown);

    console.log(`[${MODULE}] loaded`);
});
