const fs = require('fs');
const filePath = 'node_modules/react-native-css-interop/dist/runtime/native/render-component.js';
let content = fs.readFileSync(filePath, 'utf8');

// Replace the recursive stringify that crashes on React Navigation context objects
const oldStr = 'function stringify(object) {';
const newStr = `function stringify(object) {
    return "[Props summary omitted]";
}
function _unused_stringify(object) {`;

if (!content.includes('_unused_stringify') && content.includes(oldStr)) {
    content = content.replace(oldStr, newStr);
    fs.writeFileSync(filePath, content, 'utf8');
    console.log('Successfully patched react-native-css-interop render-component.js');
} else {
    console.log('Target stringify not found or already patched');
}

// Update colorSchemeObservable synchronously on theme change so NativeWind doesn't wait for native Appearance round-trip
const appearancePath = 'node_modules/react-native-css-interop/dist/runtime/native/appearance-observables.js';
let appearanceContent = fs.readFileSync(appearancePath, 'utf8');
const oldColorSchemeSet = `        if (value === "system") {
            if ((react_native_1.Platform.constants?.reactNativeVersion?.minor ?? 0) >= 82) {
                appearance.setColorScheme("unspecified");
            }
            else {
                appearance.setColorScheme(null);
            }
        }
        else {
            appearance.setColorScheme(value);
        }
        if (process.env.NODE_ENV === "test") {
            colorSchemeObservable.set(value === "system" ? "light" : value);
        }`;
const newColorSchemeSet = `        if (value === "system") {
            colorSchemeObservable.set(undefined);
            if ((react_native_1.Platform.constants?.reactNativeVersion?.minor ?? 0) >= 82) {
                appearance.setColorScheme("unspecified");
            }
            else {
                appearance.setColorScheme(null);
            }
            exports.systemColorScheme.set(resolveColorScheme(appearance.getColorScheme()));
        }
        else {
            colorSchemeObservable.set(value);
            if (typeof setTimeout === "function") {
                setTimeout(() => appearance.setColorScheme(value), 200);
            }
            else {
                appearance.setColorScheme(value);
            }
        }
        if (process.env.NODE_ENV === "test") {
            colorSchemeObservable.set(value === "system" ? "light" : value);
        }`;

if (!appearanceContent.includes('setTimeout(() => appearance.setColorScheme(value), 200)') && appearanceContent.includes(oldColorSchemeSet)) {
    appearanceContent = appearanceContent.replace(oldColorSchemeSet, newColorSchemeSet);
    fs.writeFileSync(appearancePath, appearanceContent, 'utf8');
    console.log('Successfully patched react-native-css-interop appearance-observables.js');
} else {
    console.log('Target colorScheme.set not found or already patched');
}
