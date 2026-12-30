import {applyBlockGroups, toggleBlockGroup} from '../../../src/lib/block-groups';

const button = (id, collapsed) =>
    `<button text="${id}" callbackKey="TOGGLE_BLOCK_GROUP" blockGroup="${id}" collapsed="${collapsed}"></button>`;
const grouped = id => ({
    id,
    xml: `<category name="${id}"><block type="top"/>${button('a', false)}<block type="a1"/><sep gap="36"/>` +
        `${button('b', true)}<block type="b1"/><block type="b2"/></category>`
});

const parse = ({xml}) => new DOMParser().parseFromString(xml, 'text/xml').documentElement;
const blockTypes = category => [...parse(category).querySelectorAll('block')].map(block => block.getAttribute('type'));
const buttons = category => [...parse(category).querySelectorAll('button')];

describe('block groups', () => {
    test('leaves categories without groups untouched', () => {
        const category = {id: 'plain', xml: '<category name="plain"><block type="x"/></category>'};
        expect(applyBlockGroups([category])[0]).toBe(category);
    });

    test('hides only the blocks of collapsed groups and keeps every heading', () => {
        const [category] = applyBlockGroups([grouped('initial')]);
        expect(blockTypes(category)).toEqual(['top', 'a1']);
        expect(buttons(category).map(b => b.getAttribute('text'))).toEqual(['▾ a', '▸ b']);
    });

    test('toggling a group affects only that group of that category', () => {
        const [first] = applyBlockGroups([grouped('one'), grouped('two')]);
        const [keyA, keyB] = buttons(first).map(b => b.getAttribute('blockGroup'));

        toggleBlockGroup(keyB);
        let [one, two] = applyBlockGroups([grouped('one'), grouped('two')]);
        expect(blockTypes(one)).toEqual(['top', 'a1', 'b1', 'b2']);
        expect(blockTypes(two)).toEqual(['top', 'a1']);

        toggleBlockGroup(keyA);
        toggleBlockGroup(keyB);
        [one, two] = applyBlockGroups([grouped('one'), grouped('two')]);
        expect(blockTypes(one)).toEqual(['top']);
        expect(blockTypes(two)).toEqual(['top', 'a1']);
    });
});
