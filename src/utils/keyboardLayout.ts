const english = "`qwertyuiop[]asdfghjkl;'zxcvbnm,.";
const russian = 'ёйцукенгшщзхъфывапролджэячсмитьбю';

function createLayoutMap(from: string, to: string) {
    return new Map([...from].map((key, index) => [key, to[index]]));
}

const toEnglish = createLayoutMap(russian, english);
const toRussian = createLayoutMap(english + '~{}:"<>', russian + 'ёхъжэбю');
const toEnglishWithSeparators = new Map(toEnglish).set('.', '/');
const toRussianWithSeparators = new Map(toRussian).set('/', '.');

export function getKeyboardLayoutVariants(query: string) {
    const keys = [...query];
    const translate = (layout: Map<string, string>) =>
        keys.map((key) => layout.get(key.toLowerCase()) ?? key).join('');

    // Convert each direction separately so a mixed path like prod/еуые can match prod/test.
    const asEnglish = translate(toEnglish);
    const asRussian = translate(toRussian);
    const variants = new Set([query, asEnglish, asRussian]);

    // A separator may be literal (еуые.dev) or typed in the wrong layout (.Кщще.еуые).
    if (asEnglish !== query && query.includes('.')) {
        variants.add(translate(toEnglishWithSeparators));
    }
    if (asRussian !== query && query.includes('/')) {
        variants.add(translate(toRussianWithSeparators));
    }

    return [...variants];
}
