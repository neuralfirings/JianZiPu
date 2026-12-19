# Changelog

Every released version of the JianZiPu font, newest first, in the style of
[Keep a Changelog](https://keepachangelog.com/): each version lists what was Added,
Changed, Fixed or Removed. Version numbers have a three-digit minor part (3.100,
3.200, 3.201) because the font stores its version as a number; the major number
goes up only when existing documents would look different or break. A release's
entry is written by the Release screen (builder/README.md "Releases"), and the
same text becomes the GitHub release notes.

## [Unreleased]

### Added
- A vertical word can have five rows (`:zhi4v7zhangsuo3`). Five rows are taller than a line of text: give the text more line height.
- A right-hand stroke takes up to three strings, stacked: `U432` is 历 over strings 4, 3 and 2 (was two at most, `U43`).
- Two colons start a 2 × 2 word: `::cong[zaizuo` puts 从 and 【 in the left column, 再 and 作 in the right, each column read top to bottom. Two or three characters work too.
- 弦 (絃) after a number marks it as a string: `名九七弦` is 9 hui, string 7, not 9.7, and so is `名九徽七弦` (弦 wins over a point before its number), with the numbers in digits too (`名9徽7弦`). In a chord it closes the first half: `撥大九四六弦|散五` is the same as `Bv9.4,6|05`.
- A number alone is a hui; with 弦 after it, it is a string: `五弦` is string 5. In ASCII, `S` after a number does what 弦 does: `5S` is string 5, and `Cs54S|s5,4` is `撮名五四弦｜名五，四` (hui 5, string 4).
- A Latin spelling can end in `~` and a number for a variant of a glyph: `an~2` for 按乙, `an~3` for 按丙 (乙, 丙, 丁… are 2, 3, 4…; 甲 is the plain glyph).

### Fixed
- A comma between characters of a vertical word no longer splits it into one word per character: `:cong,[,zai,zuo` is one stacked word, as `:9,9,9,9` always was.
- In MuseScore 4 (and other programs built on Qt 6.11 or older), a lyric's frame, the area you click to select it and the room its spacing leaves now cover the whole character; they used to cover only its bottom row, or only its last part. Each part of a character now has a small width of its own (0.02 em) with the same amount taken off its position, so nothing is drawn differently and every word is exactly as wide as before. Programs that read glyph positions one by one see different numbers: each part's advance and x offset change, though their sum, where the part is drawn, does not. A canvas's `measureText` can differ from 3.301 and 4.000 in about the fifth decimal of a pixel.

### Changed
- **A number alone is a string.** `3` (or `三`) on its own is string 3, drawn where `:3` and `3S` put it, not hui 3. A number with anything else in its word (`43`, `k3`, `3.5`, a chord half) reads as before.
- 十一, 十二 and 十三 typed in Chinese are always hui 11, 12 and 13 (they were 10.1, 10.2, 10.3): 10.2 is written `十徽二`, `十徽二分` or `十点二`. `十四` to `十九` are still 10.4 to 10.9.
- 徽 before a 半 that starts a word ends the hui number, the way a comma does: `名九徽半轮六` is `名九，半轮六` (9 hui, then 半轮); `名九半轮六` is still 9.5, then 轮. Otherwise 徽 is still a decimal point (`名七徽六` is 7.6), 分 may close the decimal (`名十徽二分` is 10.2), and 徽 at the end just closes the number (`名十徽` is 10).
- A character typed in ASCII now takes its own width: `k5` is one cell wide, `k5 k5` two and `k5  k5` three, where the last character of a line used to have no width until a space followed it. Text with a space after every character looks the same as before. A character typed in Chinese is unchanged: it still needs a space or `+` after it.
- `#` no longer moves the character after it. Before a character or a space it takes no room; on its own it is still an empty cell. Typed before a character in Chinese (`#名九勾五`) it gives that character its own width, which is the way to type Chinese lyrics in a music program.
- In Safari and on iPhone, text typed with `#` is now drawn where it is measured; it used to be drawn a cell wider than the room it was given.

## [3.301] - 2026-11-13

### Fixed

- On iPhone and in Safari, a vertical word (`shang34`, `:xia79`…) followed by a space no longer leaves an extra character's width of space after it. A colon typed straight after a word with no space (`s9k3:shang34`) now makes room for that word instead of drawing over it, and so does `#` after a vertical word. A vertical word with nothing after it now takes no width of its own, like every other word.

## [3.300] - 2026-11-13

### Added
- New characters, with their spellings: 从 `cong`, 头 `tou`, 再 `zai`, 作 `zuo`, 【 `[`, 曲 `qu`, 终 (終) `zhong`, 又 `you`, 推出 `tc` / `tuichu`, 游吟 `youyin`. Together they write 从头再作, 从【再作 and 曲终.
- 大 (thumb) can also be typed `da`, as well as `v`.
- A word with a character only a vertical word can hold (上, 下, 分开…) is set vertically without typing the colon: `shang34` gives the same as `:shang34`.
- Spellings can use `[` and `]` (Latin) and Chinese punctuation such as 【 】 《 》 (简体/繁體). `[` and 【 now both type the new 【 mark; 】 typed in Chinese still becomes `]`.

### Changed
- The glossary on jianzipufont.com is reorganised: numbered sections (1.1, 1.2…), a new "Numbers for String and Hui" section, a Definition column, and more example words. Rows are renumbered and some section links changed (#glossary-1d, #glossary-3c and others are gone), so old links to a row or section may land somewhere else.
- The license no longer reserves the name "JianZiPu": the font's copyright line and OFL.txt drop "with Reserved Font Name". A changed copy of the font may keep the name.

### Fixed
- Typing a word letter by letter in Chrome or Edge no longer leaves it half-built (`daiqi` set horizontally, `fenkai` or `zhua` in pieces) until the text is pasted again. Words starting with two letters drawn at the same width, such as `shang`, `ban` or `duan`, can still go wrong while typing in Chrome 153; pasted text is right.

## [3.200] - 2026-10-21

### Changed
by Nancy Liang
- Add rules for string top/bottom for non li right hand characters
- Fixed spacing issue with chords 
- Change advance of chord | to 500 
- add 8 and 9 string for 9 string guqin use case

## [3.100] - 2026-10-19

The v3.1 font (tag `v3.1`), renumbered: from here on the version is 3.100.

### Added
- added 歴 to the font as traditional version of 历
- added support for 9 string qin
- added 弦 as a character to the font, but this isn't incorporated into the code yet. Will need to incorporate this to be used as a string indicator in a later version.

## [3.0]

This version got rid of the compiler, and embedded all the logic into the font. So you can just install the font and it should work in any software. So far, I've tested with MuseScore 4.3 (note: doesn't work in versions after this for some reason), Sibelius, Word, Chrome, and Safari.

## [2]

This version was created using the TW-Kai font as a base. It looked so much better. It used JavaScript to pick which glyphs to use in a "word" so it relied on a compiler. 

You had to entire in text through a compiler, then copy/paste the unicodes into a document that had the font installed. 

Demo here: https://guqintabs.com/jianzipu/v2/

## [1]

This version was created using the Ma Shan Zheng font as a base. The balance of the glyphs left lot to be desiered. 

The code worked, but it didn't look great. 

Also, the nomenclature didn't really follow how a JZP character is "read" aloud. 

Demo here: https://guqintabs.com/jianzipu/v1/