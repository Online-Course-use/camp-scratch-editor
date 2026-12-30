/**
 * Collapsible block groups in the palette.
 *
 * An extension starts a group with a BUTTON block whose `func` is TOGGLE_BLOCK_GROUP; the group reaches to the next
 * such button or to the end of the category. The VM only describes the groups. Which ones are collapsed is a matter
 * of palette display, so it is tracked here and never saved with the project.
 */
const TOGGLE_BLOCK_GROUP = 'TOGGLE_BLOCK_GROUP';

// Kept at module level so that the choice survives the blocks container unmounting (e.g. in player-only mode).
const collapsedByGroup = new Map();

const groupKey = (categoryId, groupId) => `${categoryId}/${groupId}`;

/**
 * Hide the contents of collapsed groups and mark each group's button with its current state.
 * @param {Array.<{id: string, xml: string}>} categoriesXML - categories as returned by the VM's getBlocksXML.
 * @returns {Array.<{id: string, xml: string}>} the categories, with collapsed groups emptied.
 */
const applyBlockGroups = categoriesXML => categoriesXML.map(category => {
    if (!category.xml.includes(TOGGLE_BLOCK_GROUP)) return category;

    const dom = new DOMParser().parseFromString(category.xml, 'text/xml');
    let isCollapsed = false;
    for (const element of Array.from(dom.documentElement.children)) {
        if (element.getAttribute('callbackKey') === TOGGLE_BLOCK_GROUP) {
            const key = groupKey(category.id, element.getAttribute('blockGroup'));
            if (!collapsedByGroup.has(key)) {
                collapsedByGroup.set(key, element.getAttribute('collapsed') === 'true');
            }
            isCollapsed = collapsedByGroup.get(key);
            element.setAttribute('blockGroup', key);
            element.setAttribute('text', `${isCollapsed ? '▸' : '▾'} ${element.getAttribute('text')}`);
            element.setAttribute('web-class', 'blockGroupButton');
        } else if (isCollapsed) {
            element.remove();
        }
    }
    return {...category, xml: new XMLSerializer().serializeToString(dom)};
});

/**
 * Collapse an expanded group, or expand a collapsed one. Takes effect the next time applyBlockGroups runs.
 * @param {string} key - the `blockGroup` attribute that applyBlockGroups put on the group's button.
 */
const toggleBlockGroup = key => {
    collapsedByGroup.set(key, !collapsedByGroup.get(key));
};

export {
    TOGGLE_BLOCK_GROUP,
    applyBlockGroups,
    toggleBlockGroup
};
