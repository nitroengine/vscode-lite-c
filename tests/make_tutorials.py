# Writes the tutorials: TUTORIALS.md for GitHub, lite-c.html for the website (into the folder given). One text for both.
import re, os, sys, html
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); SITE = os.path.expanduser('~/Projects/nitroengine/nitroengine.github.io/'); OUT = sys.argv[1]
REL = 'https://github.com/nitroengine/vscode-lite-c/releases/latest/download/'
T = [
('setup', 'Setting it up', 'Once, before anything else.', [
 'In VS Code, open **Extensions** (Ctrl+Shift+X), click the `...` at the top and choose **Install from VSIX**. Pick `lite-c-gamestudio.vsix`.',
 'Restart VS Code.',
 'Choose **File > Open Folder** and open the unpacked `lite-c-test` folder. If VS Code asks whether you trust it, say yes.',
 'Click `run_me.c`. The bottom right corner should say **Lite-C**.',
 'If it says **GameStudio?** there, click that and choose your GStudio8 folder.'], 'Always open the whole folder of a project, not just one script. That way it knows the names from all your scripts.', '', ''),
('run', 'Run your game', 'Straight from VS Code.', [
 'Open `run_me.c` and press **F5**. The game starts, and a number counts up.',
 'Press **Shift+F5** to close it. Esc in the game does the same here.',
 'Change `"It runs!"` to something else.',
 'Press **F5** again. It saves your script first, so you see the new text.'], 'In your own project, F5 works from any script. It finds the one with `main` in it.', 'run', 'The game, started with F5'),
('mistake', 'Find the line with the mistake', 'When GameStudio refuses a script, you go straight to the line.', [
 'Open `mistakes.c` and press **F5**. GameStudio refuses the script.',
 'Look at VS Code: the cursor is on the line GameStudio refused.',
 'Press **Shift+F5** to close GameStudio\'s error window.',
 'In your own script, fix that line and press **F5** again.'], 'To have the error window close by itself, turn on the setting `lite-c.closeErrorWindow`.', '', ''),
('missing', 'Find a missing file', 'A picture, sound, model or level that isn\'t there.', [
 'Open `missing.c` and press **F5**. GameStudio can\'t open `bar.pcx`.',
 'VS Code opens `missing_part.c`, on the line that names the picture.',
 'Press **Shift+F5** to close the error window.',
 'In your own project, correct the name or put the file in the folder, and press **F5** again.'], '', 'missing', 'The line that names the missing picture, with GameStudio\'s error window beside it'),
('marks', 'Mistakes marked while you type', 'Some C doesn\'t work in Lite-C. You see it before you run anything.', [
 'Open `mistakes.c`. Red lines are things GameStudio refuses.',
 'Rest the mouse on the red `?` in line 12. The message says what to write instead.',
 'Look at line 13: the same thing, written the Lite-C way.',
 'Rest the mouse on the yellow line in line 21. That check crashes the game when `enemy` is empty. Line 22 is the safe way.'], 'It marks the most common ones, not every mistake. To turn the marks off, use the setting `lite-c.warnings`.', 'mistakes', 'A marked mistake, with what to write instead'),
('tidy', 'Tidy a script', 'Indentation, spaces, braces and empty lines, all at once.', [
 'Open `messy.c`.',
 'Press **Shift+Alt+F** on Windows, or **Ctrl+Shift+I** on Linux. You can also right-click and choose **Format Document**.',
 'The script is tidy, and your cursor is still in the same place. **Ctrl+Z** brings the mess back.',
 'To tidy only a part, select those lines, right-click and choose **Format Selection**.'], 'To tidy every time you save, turn on the setting `editor.formatOnSave`.', 'tidy', 'Before and after'),
('braces', 'Choose where the braces go', 'On their own line, or at the end of the line.', [
 'Open the settings with **Ctrl+,** (Ctrl and the comma key).',
 'Type `lite-c.braces` in the search box.',
 'Choose `newLine` for braces on their own line, like in the manual, `sameLine` for the end of the line, or `keep` to leave them where they are.',
 'Open `messy.c` and tidy it again to see the difference.'], 'A block that\'s all on one line, like `if (x) { y = 1; }`, stays on one line. How far the lines step in follows VS Code\'s Tab Size.', '', ''),
('help', 'Read GameStudio\'s help', 'Without leaving your script.', [
 'Open `main.c` and rest the mouse on `ent_create`, in line 18.',
 'Move the mouse into the help and scroll down. Many words have a code example at the end.',
 'Rest the mouse on `add_score`, further down. This one is from `guard.c`, and it shows the comment written above it.',
 'Write a comment like that above your own functions, and it shows up the same way.'], '', 'help', 'The help for ent_create'),
('fill', 'Fill-in as you type', 'Less typing, and fewer wrong names.', [
 'Open `main.c`, click at the end of line 21 and press **Enter**.',
 'Type `enemy.` with the dot. The list shows what an entity has. `health` is there too, because `guard.c` gives a skill that name.',
 'Choose one with the arrow keys and press **Enter**.',
 'Now type `ent_create(`. It shows what goes in the brackets, and which part you\'re at.',
 'Click at the end of line 11, inside the panel, press **Enter** and type `al`. Now you get a panel\'s settings, like `alpha`.'], 'If the list doesn\'t open, press **Ctrl+Space**.', 'fill_in', 'The list after enemy and a dot'),
('jump', 'Jump around your scripts', 'From where a name is used to where it\'s made.', [
 'Open `main.c` and click on `guard_walk`, in line 18.',
 'Press **F12**. You\'re in `guard.c`, where it\'s made.',
 'Press **Alt+Left** on Windows, or **Ctrl+Alt+-** on Linux, to go back.',
 'Press **Ctrl+Shift+O** for a list of everything in this script. Type a few letters and press **Enter** to go there.'], 'F12 also works on the engine\'s own names, like `ENTITY`, and on `#include` lines.', '', ''),
]
def md(s): return s
out = '# Lite-C for VS Code: tutorials\n\nShort ones, four or five steps each. They use the small scripts in [lite-c-test.zip](' + REL + 'lite-c-test.zip).\n\n' + ''.join(f'- [{t}](#{re.sub(r"[^a-z0-9 -]", "", t.lower()).replace(" ", "-")})\n' for _, t, *_ in T)
for _, t, lead, steps, tip, *_ in T: out += f'\n## {t}\n\n{lead}\n\n' + ''.join(f'{i}. {s}\n' for i, s in enumerate(steps, 1)) + (f'\n**Good to know:** {tip}\n' if tip else '')
open(R + '/TUTORIALS.md', 'w').write(out)
def h(s): s = html.escape(s, quote=False); s = re.sub(r'`(.+?)`', r'<code>\1</code>', s); return re.sub(r'\*\*(.+?)\*\*', r'<b>\1</b>', s)
# the page around it is the one of the TrenchBroom tutorials
p = open(SITE + 'trenchbroom.html').read(); head = p[:p.index('<header>')]; foot = p[p.index('</main>'):]
head = re.sub(r'<title>.*?</title>', '<title>Lite-C for VS Code: tutorials</title>', head); head = re.sub(r'(<meta name="description" content=").*?"', r'\1Short tutorials for writing 3D GameStudio scripts in VS Code: run the game, find mistakes, tidy scripts, help and fill-in."', head)
page = head + f'''<header>
  <div class="wrap">
    <a href="index.html"><img src="images/logo.png" alt="Nitro logo"></a>
    <div>
      <h1 style="font-size:40px"><span>Lite-C</span> tutorials</h1>
      <p class="tag">Writing 3D GameStudio scripts in VS Code, in four or five steps each.</p>
      <nav>
        <a href="index.html#lite-c">Back to Lite-C for VS Code</a>
        <a href="{REL}lite-c-gamestudio.vsix">Download</a>
      </nav>
    </div>
  </div>
</header>

<main class="wrap">
  <h2>Pick one</h2>
  <p>They use a few <a href="{REL}lite-c-test.zip">small scripts to play with</a>. Download and unpack them first.</p>
  <ul class="list">
''' + ''.join(f'    <li><a href="#{i}">{h(t)}</a></li>\n' for i, t, *_ in T) + '  </ul>\n\n'
for i, t, lead, steps, tip, pic, alt in T: page += f'  <div class="card" id="{i}">\n    <h3>{h(t)}</h3>\n    <p>{h(lead)}</p>\n    <ol>\n' + ''.join(f'      <li>{h(s)}</li>\n' for s in steps) + '    </ol>\n' + (f'    <p class="tip"><b>Good to know:</b> {h(tip)}</p>\n' if tip else '') + (f'    <div class="one wide"><img src="images/lite_c_{pic}.png" alt="{h(alt)}"></div>\n' if pic else '') + '  </div>\n\n'
open(OUT + '/lite-c.html', 'w').write(page + foot); print(len(T), 'tutorials')
