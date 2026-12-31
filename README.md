# Lite-C for GameStudio

VS Code reads Lite-C scripts as plain C, so correct Lite-C gets marked as wrong. This extension makes Lite-C a language of its own.

**[Tutorials](https://nitroengine.dev/lite-c.html)**, four or five steps each: run your game, find mistakes, tidy a script, help, fill-in and more.

Still in testing. Made on Linux with GameStudio 8.47.1; version 0.3.0 has also been used on Windows. If something goes wrong, open an issue or tell me on the GameStudio forum.

## What it does

- **F5 runs the game** in GameStudio's engine. It saves your scripts first, and works from any script of the project: it finds the one with `main` in it. F5 again starts the game over, Shift+F5 closes it. There's a play button at the top right too.
- **Takes you to the mistake.** When GameStudio's compiler refuses a script, F5 opens the right file on the right line. A picture, sound, model or level it can't find: F5 brings you to where your script names it. GameStudio's own error window stays open; the setting `lite-c.closeErrorWindow` closes it for you.
- **Tidies your script.** Format Document (Shift+Alt+F on Windows, Ctrl+Shift+I on Linux) sets the indentation and the spaces, puts every `{` and `}` in the same style, and leaves one empty line where there were more. The cursor stays where it was. Your words and comments never change. If a bracket isn't closed, it changes nothing and says which line. The setting `lite-c.braces` chooses the style: `newLine` (as in GameStudio's manual), `sameLine`, or `keep` to leave them alone. A block that is all on one line stays on it. `case` goes right under its `switch`, as the C/C++ extension does it; the setting `lite-c.indentCase` puts it one step in. It follows VS Code's Tab Size, and `"editor.formatOnSave"` works too.
- **No false errors.** Scripts in GameStudio projects open as Lite-C, so the C extension leaves them alone.
- **Marks C that Lite-C doesn't have:** `? :`, `enum`, `union`, `#if`, `#elif`, `bool`, `long long`, `class`, `new`, `for (var i = 0; ...)`, `var& x`, copying a struct with `=`, and filling a struct like `VECTOR v = {1, 2, 3}`. Each one was tried on GameStudio's own compiler (8.47.1).
- **Warns about a crash:** `if (enemy != NULL && enemy.x > 1)` crashes in Lite-C when `enemy` is empty, because both sides are always worked out.
- **Coloring** for Lite-C, with the engine's own functions and variables told apart from yours, and a color of their own for members, like `health` in `my.health` (a few themes, like Monokai, keep those plain).
- **Fill-in as you type.** `my.` lists what an entity has, including your own names like `#define health skill[20]`. Inside a `PANEL` or `MATERIAL` it offers that object's settings.
- **Help when you point at a word:** the text from GameStudio's own command help, and your own comments for your own functions.
- **Jump to where something is made** with F12: functions, actions, variables, defines and `#include` files, also in the engine's headers.
- **What goes in the brackets** while you type a call, and an outline of each script.

## Installing

1. Download the [`.vsix` file](https://github.com/nitroengine/vscode-lite-c/releases/latest/download/lite-c-gamestudio.vsix).
2. In VS Code, open Extensions (Ctrl+Shift+X), click the `...` at the top, choose **Install from VSIX**, and pick the file.
3. Open your project's **folder** (File > Open Folder), then a script. The bottom right corner should say **Lite-C**.

It looks for GameStudio in the usual places. If it can't find it, click **GameStudio?** at the bottom right and choose the folder.

The functions and the help come from your own copy of GameStudio. None of its files are in this extension.

## Good to know

- To read one file as C again, click **Lite-C** at the bottom right and choose C. To turn the switching off everywhere, use the setting `lite-c.autoDetect`. To turn the marks off, use `lite-c.warnings`.
- It marks only what's listed above, not every mistake. GameStudio's compiler still has the last word.
- F5 starts the engine with `-diag`, so it leaves an `acklog.txt` in the folder of your main script. That's where the mistake's line comes from.
- On Linux, F5 runs the engine with Wine, in the Wine folder GameStudio is installed in.
- **Restricted Mode:** VS Code turns many extensions off in a folder you haven't said you trust. This one works there too, except for F5: trust the folder to run your game. If other extensions seem dead, click **Restricted Mode** at the bottom left and trust the folder.

zlib license. Not connected with Conitec or Microsoft.
