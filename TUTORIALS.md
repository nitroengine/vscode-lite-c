# Lite-C for VS Code: tutorials

Short ones, four or five steps each. They use the small scripts in [lite-c-test.zip](https://github.com/nitroengine/vscode-lite-c/releases/latest/download/lite-c-test.zip).

- [Setting it up](#setting-it-up)
- [Run your game](#run-your-game)
- [Find the line with the mistake](#find-the-line-with-the-mistake)
- [Find a missing file](#find-a-missing-file)
- [Mistakes marked while you type](#mistakes-marked-while-you-type)
- [Tidy a script](#tidy-a-script)
- [Choose where the braces go](#choose-where-the-braces-go)
- [Read GameStudio's help](#read-gamestudios-help)
- [Fill-in as you type](#fill-in-as-you-type)
- [Jump around your scripts](#jump-around-your-scripts)

## Setting it up

Once, before anything else.

1. In VS Code, open **Extensions** (Ctrl+Shift+X), click the `...` at the top and choose **Install from VSIX**. Pick `lite-c-gamestudio.vsix`.
2. Restart VS Code.
3. Choose **File > Open Folder** and open the unpacked `lite-c-test` folder. If VS Code asks whether you trust it, say yes.
4. Click `run_me.c`. The bottom right corner should say **Lite-C**.
5. If it says **GameStudio?** there, click that and choose your GStudio8 folder.

**Good to know:** Always open the whole folder of a project, not just one script. That way it knows the names from all your scripts.

## Run your game

Straight from VS Code.

1. Open `run_me.c` and press **F5**. The game starts, and a number counts up.
2. Press **Shift+F5** to close it. Esc in the game does the same here.
3. Change `"It runs!"` to something else.
4. Press **F5** again. It saves your script first, so you see the new text.

**Good to know:** In your own project, F5 works from any script. It finds the one with `main` in it.

## Find the line with the mistake

When GameStudio refuses a script, you go straight to the line.

1. Open `mistakes.c` and press **F5**. GameStudio refuses the script.
2. Look at VS Code: the cursor is on the line GameStudio refused.
3. Press **Shift+F5** to close GameStudio's error window.
4. In your own script, fix that line and press **F5** again.

**Good to know:** To have the error window close by itself, turn on the setting `lite-c.closeErrorWindow`.

## Find a missing file

A picture, sound, model or level that isn't there.

1. Open `missing.c` and press **F5**. GameStudio can't open `bar.pcx`.
2. VS Code opens `missing_part.c`, on the line that names the picture.
3. Press **Shift+F5** to close the error window.
4. In your own project, correct the name or put the file in the folder, and press **F5** again.

## Mistakes marked while you type

Some C doesn't work in Lite-C. You see it before you run anything.

1. Open `mistakes.c`. Red lines are things GameStudio refuses.
2. Rest the mouse on the red `?` in line 12. The message says what to write instead.
3. Look at line 13: the same thing, written the Lite-C way.
4. Rest the mouse on the yellow line in line 21. That check crashes the game when `enemy` is empty. Line 22 is the safe way.

**Good to know:** It marks the most common ones, not every mistake. To turn the marks off, use the setting `lite-c.warnings`.

## Tidy a script

Indentation, spaces, braces and empty lines, all at once.

1. Open `messy.c`.
2. Press **Shift+Alt+F** on Windows, or **Ctrl+Shift+I** on Linux. You can also right-click and choose **Format Document**.
3. The script is tidy, and your cursor is still in the same place. **Ctrl+Z** brings the mess back.
4. To tidy only a part, select those lines, right-click and choose **Format Selection**.

**Good to know:** To tidy every time you save, turn on the setting `editor.formatOnSave`.

## Choose where the braces go

On their own line, or at the end of the line.

1. Open the settings with **Ctrl+,** (Ctrl and the comma key).
2. Type `lite-c.braces` in the search box.
3. Choose `newLine` for braces on their own line, like in the manual, `sameLine` for the end of the line, or `keep` to leave them where they are.
4. Open `messy.c` and tidy it again to see the difference.

**Good to know:** A block that's all on one line, like `if (x) { y = 1; }`, stays on one line. How far the lines step in follows VS Code's Tab Size.

## Read GameStudio's help

Without leaving your script.

1. Open `main.c` and rest the mouse on `ent_create`, in line 18.
2. Move the mouse into the help and scroll down. Many words have a code example at the end.
3. Rest the mouse on `add_score`, further down. This one is from `guard.c`, and it shows the comment written above it.
4. Write a comment like that above your own functions, and it shows up the same way.

## Fill-in as you type

Less typing, and fewer wrong names.

1. Open `main.c`, click at the end of line 21 and press **Enter**.
2. Type `enemy.` with the dot. The list shows what an entity has. `health` is there too, because `guard.c` gives a skill that name.
3. Choose one with the arrow keys and press **Enter**.
4. Now type `ent_create(`. It shows what goes in the brackets, and which part you're at.
5. Click at the end of line 11, inside the panel, press **Enter** and type `al`. Now you get a panel's settings, like `alpha`.

**Good to know:** If the list doesn't open, press **Ctrl+Space**.

## Jump around your scripts

From where a name is used to where it's made.

1. Open `main.c` and click on `guard_walk`, in line 18.
2. Press **F12**. You're in `guard.c`, where it's made.
3. Press **Alt+Left** on Windows, or **Ctrl+Alt+-** on Linux, to go back.
4. Press **Ctrl+Shift+O** for a list of everything in this script. Type a few letters and press **Enter** to go there.

**Good to know:** F12 also works on the engine's own names, like `ENTITY`, and on `#include` lines.
