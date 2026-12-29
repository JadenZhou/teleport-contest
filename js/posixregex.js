// C ref: sys/share/posixregex.c -- POSIX extended regular expressions, for
// autopickup exceptions, menu colors and message types. A compiled pattern
// isn't kept: the lists live in `game` and hold the pattern's text.

const char_classes = {
    alpha: "A-Za-z", digit: "0-9", alnum: "A-Za-z0-9", upper: "A-Z",
    lower: "a-z", space: "\\s", blank: " \\t", xdigit: "0-9A-Fa-f",
    punct: "!-\\/:-@\\[-`{-~", print: " -~", graph: "!-~", cntrl: "\\x00-\\x1f\\x7f",
};

/* the JavaScript source of a POSIX bracket expression starting at s[i];
   returns [source, index after it], or null if it isn't closed */
function bracket_source(s, i) {
    let src = "[", start = i + 1;

    i++;
    if (s[i] === '^') {
        src += '^';
        start = ++i;
    }
    for (; i < s.length; i++) {
        const named = /^\[:([a-z]+):\]/.exec(s.slice(i));
        if (named && char_classes[named[1]]) {
            src += char_classes[named[1]];
            i += named[0].length - 1;
        } else if (s[i] === ']' && i > start) {
            return [`${src}]`, i + 1];
        } else {
            src += (s[i] === '\\' || s[i] === '[' || s[i] === ']') ? `\\${s[i]}` : s[i];
        }
    }
    return null;
}

// C ref: posixregex.c regex_compile(), regex_error_desc()
/* returns { re } or { error: what regerror() says } */
export function regex_compile(s) {
    let src = '', depth = 0;
    const no_operand = { error: "repetition-operator operand invalid" };

    if (!s)
        return { error: "empty (sub)expression" };
    for (let i = 0; i < s.length;) {
        const c = s[i];
        if (c === '[') {
            const bracket = bracket_source(s, i);
            if (!bracket)
                return { error: "brackets ([ ]) not balanced" };
            src += bracket[0];
            i = bracket[1];
            continue;
        }
        if (c === '\\') {
            if (i + 1 >= s.length)
                return { error: "trailing backslash (\\)" };
            src += /[A-Za-z0-9]/.test(s[i + 1]) ? s[i + 1] : `\\${s[i + 1]}`;
            i += 2;
            continue;
        }
        if ("*+?".includes(c) && (i === 0 || "(|".includes(s[i - 1]) && s[i - 2] !== '\\'))
            return no_operand;
        if (c === '(')
            depth++;
        else if (c === ')' && --depth < 0)
            return { error: "parentheses not balanced" };
        src += c;
        i++;
    }
    if (depth)
        return { error: "parentheses not balanced" };
    try {
        return { re: new RegExp(src) };
    } catch {
        return no_operand;
    }
}

// C ref: posixregex.c regex_match()
export function regex_match(s, pattern) {
    return regex_compile(pattern).re.test(s);
}
