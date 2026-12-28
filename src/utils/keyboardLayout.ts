const english = "`qwertyuiop[]asdfghjkl;'zxcvbnm,.";
const russian = 'ёйцукенгшщзхъфывапролджэячсмитьбю';

function createLayoutMap(from: string, to: string) {
    return new Map([...from].map((key, index) => [key, to[index]]));
}

const toEnglish = createLayoutMap(russian, english);
const toRussian = createLayoutMap(english, russian);

export function getKeyboardLayoutVariants(query: string) {
    const keys = [...query];
    const variants = new Set([query]);

    // Convert each direction separately so a mixed path like prod/еуые can match prod/test.
    for (const layout of [toEnglish, toRussian]) {
        variants.add(keys.map((key) => layout.get(key.toLowerCase()) ?? key).join(''));
    }

    return [...variants];
}
