# P-Week 3 — Py-Comics-Translator

> **Repo:** [Py-Comics-Translator](https://github.com/Luispapiernik/Py-Comics-Translator)
> **Pair with:** Main program Week 5 (hexagonal, ports and adapters).
>
> **This is the project your CV highlights** — *"Automated media translation using OCR and TensorFlow… showcases the ability to stitch together complex, heterogeneous libraries into a seamless, user-friendly product."* Expect it to be asked about by name.
>
> **And it has a gift in it:** your own TODO comment already identifies the refactoring that Week 5 teaches. Using that is one of the strongest moves available to you in this interview.

> **Credit:** the segmentation comes from the open-source project [SickZil-Machine](https://github.com/KUR-creative/SickZil-Machine). The project's own work is the pipeline around it.

---

## 1. What it is

### 1.1 The job

You give the program a folder with comic pages in English. It writes the same pages with the text in Spanish. A person who did this by hand would find the text, erase it, translate it and write the translation into the same place. The program has one stage for each of these steps.

```text
   input page (image)
        │
        ▼
┌───────────────────┐
│ 1. SEGMENT        │  segment_image()          TensorFlow, ready-made models
│                   │  → page without text, image with only the text
└───────┬───────────┘
        ▼
┌───────────────────┐
│ 2. DETECT         │  detect_text()            OpenCV
│                   │  → list of ((x, y, width, height), cropped image)
└───────┬───────────┘
        ▼  for each box
┌───────────────────┐
│ 3. OCR            │  get_text()               Tesseract
│                   │  → string
└───────┬───────────┘
        ▼
┌───────────────────┐
│ 4. TRANSLATE      │  translate()              Google or DeepL
│                   │  → string
└───────┬───────────┘
        ▼
┌───────────────────┐
│ 5. DRAW + COMPOSE │  get_drawed_text(), ImageChops.multiply()
│                   │  → new text on the page without text
└───────┬───────────┘
        ▼
   translated page
```

### 1.2 The words in the diagram

- **Segmentation** decides for every pixel to which class it belongs. Here there are two classes: text and not text. The result is a **mask**, an image that is white where there is text.
- **Inpainting** fills a removed area so that it looks natural.
- **OCR** (optical character recognition) turns a picture of text into characters. **Tesseract** is a widely used open-source OCR program.
- **OpenCV** is a library of classic image operations. **TensorFlow** is a library for building and running neural networks.
- **Compositing** means combining several images into one.

### 1.3 Why the whole is harder than its parts

The stages run in sequence, and each one works with the output of the one before. If segmentation leaves a piece of a letter, OCR reads nonsense. The translator translates the nonsense, and stage 5 draws it neatly.

Errors multiply. **Assume** that each stage is right for 90% of the text blocks:

```text
0.9 × 0.9 × 0.9 × 0.9 × 0.9 = 0.59
```

So about 41 of 100 blocks have at least one error, although every stage looks good alone. **The 90% is only an example**, not a measurement. Always say "assume", because the next question is "how did you measure that?"

> 🎯 **The opening:** "It translates comic pages automatically. You point it at a folder and get the same pages in Spanish. It's a pipeline of five stages: a pre-trained network separates the lettering from the art and fills the gaps, OpenCV finds the text blocks, Tesseract reads them, a translation service translates, and the new text is drawn into the old place.
>
> **I didn't train the models. My work was the integration**, and what made it hard is that every stage can fail and the errors add up. The final page looks wrong and doesn't tell you which stage was responsible. So the most useful thing I built was the possibility to see every intermediate result."

---

## 2. Why each stage is hard (the domain knowledge)

Say something specific about each stage. This separates "I called a library" from "I understood the problem".

### 2.1 Segmentation: the problem

The simple idea is a *threshold*: every pixel darker than some value is text. In a comic, the outlines, the hair and the shadows are as dark as the letters. Brightness can't separate them. Shape and context can, and that is what a trained network learns.

The module uses two networks. The first (`snet`) receives the page and returns the mask. The second (`cnet`, a *completion* network) receives the page and the mask and paints the hidden area. Large images are cut in half until each piece is below a pixel limit, so that the memory is sufficient.

### 2.2 Built on open source

The segmentation comes from the open-source project SickZil-Machine, which separates the text from the drawing on manga pages. Here it is wrapped in one function that returns a clean page plus a text layer, and the pipeline is built around that function.

Building on open source is normal, and saying it early is part of a good presentation. It also moves the conversation to the part that is interesting here: the integration.

> 🎯 **If they ask about the network:** "The segmentation comes from an open-source project, SickZil-Machine. I use it through one function that returns a clean page and a text layer. My part is the pipeline around it: detection, OCR, translation, drawing and the debugging output."

### 2.3 Detection

`detect_text` receives the image that contains only text and returns boxes. It has four steps:

1. **Grey image**, then a threshold with **Otsu's method**, which chooses the limit between dark and light from the image itself. A threshold works *here*, because the drawing is already gone.
2. **Dilation:** every dark area grows, with a square of 20 × 20 pixels. Letters that are close to each other melt into one area. Without this step, every letter would be its own box.
3. **Contours:** OpenCV returns the outline of every connected area.
4. **Boxes:** the rectangle around each outline, except those of 5 pixels or less.

The number 20 decides what counts as "one block". This experiment uses the same operations:

```python
import cv2
import numpy as np


def boxes(gap: int) -> list[tuple[int, int, int, int]]:
    """Two dark 'words', 60 pixels wide, with a horizontal gap between them."""
    page = np.full((100, 300), 255, dtype=np.uint8)
    page[40:60, 20:80] = 0
    page[40:60, 80 + gap : 140 + gap] = 0
    _, dark = cv2.threshold(page, 0, 255, cv2.THRESH_OTSU | cv2.THRESH_BINARY_INV)
    kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (20, 20))
    grown = cv2.dilate(dark, kernel, iterations=1)
    contours, _ = cv2.findContours(grown, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    return [tuple(int(v) for v in cv2.boundingRect(c)) for c in contours]


print("gap 15:", boxes(15))
print("gap 40:", boxes(40))
```

```text
gap 15: [(11, 31, 154, 39)]
gap 40: [(111, 31, 79, 39), (11, 31, 79, 39)]
```

Each tuple is x, y, width, height. With a gap of 15 pixels, two words become one block. With 40 they stay apart. So on a page scanned at double the resolution, the same bubble can fall into pieces. The size should depend on the resolution or on the height of the letters. The code has a TODO that says that such values must become parameters.

The second result shows another problem: the right box comes first. OpenCV doesn't return the boxes in **reading order**. For translation with context (§2.5) you must sort them.

### 2.4 OCR

OCR engines are mostly made for printed documents. Comic lettering is different in several ways: hand-drawn or decorative fonts, text only in capitals, short and curved lines, and words divided with hyphens. The usual errors are `l`, `I` and `1`, and stray punctuation.

The call is `pytesseract.image_to_string(image)` with no options. Two are worth trying. `lang="eng"` names the language, which is also the default. `config="--psm 6"` sets the *page segmentation mode* to "one uniform block of text", which describes a bubble better than the default, a full page. Compare the results on a few of your pages before you claim an effect.

### 2.5 Translation

Comics are difficult to translate: idioms, sound words such as "BAM", and sentences that continue in the next bubble. This program sends **each bubble alone**. The translator doesn't see who speaks or what was said before. In Spanish that decides between *tú* and *usted*, and the gender of adjectives. This is a limit of the design, not of the translator. A notes file in the repository, `translate_considerations.txt`, already lists sound words, names, context and the choice of translator as open questions.

**Which service?** The function uses the package `deep_translator` and accepts `"google"` (the default) or `"deepl"`. The pipeline never passes the argument, so it always uses Google. This class doesn't call Google's paid API. It requests the public web page of Google Translate and reads the result out of the HTML. Consequences:

- it needs no key and costs nothing;
- the page can change or block you, and the package has its own error for "too many requests" (HTTP status 429);
- a text can have at most 5,000 characters;
- it isn't an official interface, so for a product you would use the paid API with a contract.

### 2.6 Drawing the new text

Translated text has another length, and Spanish is usually longer than English. This is the classic problem of **localisation**, adapting a product to another language. The bubble doesn't grow.

The current code draws the text once, in 12 points, from the upper left corner of the box, and doesn't look for a font size or break lines by width. Long translations can leave the box and are cut off. The solution is in §8.

---

## 3. The observability decision — your best story here

### 3.1 The problem

**Observability** means that you can understand what happens inside a system from what it writes out. For this pipeline, the final image says *that* something failed, but not *where*. A missed box, a wrong letter and a bad translation look the same: strange text in a bubble.

### 3.2 What the code does

The debugging method saves every intermediate result (shortened here):

```python
def for_test_translate_single_page(self, input_filename, output_filename):
    img_without_text, img_with_text = segment_image(img_to_translate)

    imgutils.save(output_filename.replace("outputs", "segmented"), img_without_text)
    imgutils.save(output_filename.replace("outputs", "text"), img_with_text)

    for (x, y, width, height), cropped in rects:
        ...
        drawed_text = Image.fromarray(cropped).convert("RGB")
        drawed_text.save(output_filename.replace("outputs", "detected").replace(".png", f"_{i}.png"))
        if self.is_valid_text(string):
            drawed_text = get_drawed_text((width, height), string, self.font)
        drawed_text.save(output_filename.replace("outputs", "results").replace(".png", f"_{i}.png"))
```

| Folder | Content | If this is the first wrong image, the problem is |
|---|---|---|
| `segmented` | The page without text | Segmentation or inpainting |
| `text` | Only the text | Segmentation |
| `detected` | One file per box | Detection |
| `results` | The new lettering per box | OCR, translation or drawing |

The strings aren't saved, so the last row covers three stages. Writing the OCR text and the translation into a small text file per page would separate them. That is the cheapest improvement in the project.

> 🎯 **"In a pipeline like this you can't debug from the final output. Bad segmentation, a missed box, wrong OCR and a bad translation all produce a page that looks wrong. So the program saves every intermediate image in its own folder. You open the folders side by side, and the first image that's wrong tells you the stage. It's logging, but for images. In a distributed system I'd do the same with a trace: when a request crosses five services, the last error doesn't tell you where it started."**

A **trace** records every step of one request under a shared ID, often called a *correlation ID*, so that the entries of all services can be put together.

### 3.3 What to criticise in the implementation

There are two page methods, a clean one and the debugging one. Compare them: **they behave the same**. In both, `drawed_text` first holds the original crop, and is replaced only if the translated string has more than 3 characters. This is a deliberate fallback: if the text looks invalid, the original lettering is put back. Saving it into `detected` before the replacement is correct. The real criticisms are these:

1. **The method exists twice.** Every change must be made in both copies. No bug has come from it *yet*.
2. **The debug version is the one that always runs.** `translate_comic()` calls `for_test_translate_single_page`. Nothing calls the clean method.
3. **The name is misleading.** A variable called "drawn text" holds the original crop. That's how a future bug starts: somebody "fixes" one copy.
4. **The folders come from replacing text in the path.** This table shows `replace("outputs", …)` for three output paths:

| Output file | Segmented page goes to | Crop 0 goes to |
|---|---|---|
| `./images/outputs/page_1.png` | `./images/segmented/page_1.png` ✅ | `./images/detected/page_1_0.png` ✅ |
| `./images/outputs/page_1.jpg` | `./images/segmented/page_1.jpg` ✅ | `./images/detected/page_1.jpg` ❌ no number, so every crop overwrites the last |
| `./out/page_1.png` | `./out/page_1.png` ❌ same file as the result | `./out/page_1_0.png` ❌ mixed with the results |

The default pattern for file names accepts both `jpg` and `png`, so the second row happens in normal use.

> 🎯 **"What I'd criticise is the implementation. The whole method is copied to add the save calls, and the debug copy is the one that runs. The right design is one method that receives a debug object: one implementation writes files, the other does nothing. That's dependency injection."**

**Dependency injection** means that an object receives what it needs from outside instead of creating it. The code is in §5.

---

## 4. The compositing trick

### 4.1 What it does

```python
target_image = img_without_text.crop((x, y, x + width, y + height))
drawed_text = get_drawed_text((width, height), string, self.font)
target_image = ImageChops.multiply(drawed_text, target_image)
img_without_text.paste(target_image, (x, y))
```

Cut out the cleaned background, draw black text on a white rectangle of the same size, multiply the two images, and paste the result back.

`ImageChops.multiply` works on each pixel and each colour channel: `result = a × b / 255`. A pixel value goes from 0 (dark) to 255 (light).

```python
from PIL import Image, ImageChops

WHITE, BLACK = (255, 255, 255), (0, 0, 0)


def blend(text: tuple[int, int, int], background: tuple[int, int, int]) -> tuple[int, ...]:
    a = Image.new("RGB", (1, 1), text)
    b = Image.new("RGB", (1, 1), background)
    return ImageChops.multiply(a, b).getpixel((0, 0))


for name, background in (("cream bubble", (250, 245, 230)), ("dark bubble", (40, 40, 60))):
    print(f"{name}: white text pixel -> {blend(WHITE, background)}, black -> {blend(BLACK, background)}")
print("grey edge on cream:", blend((128, 128, 128), (250, 245, 230)))
```

```text
cream bubble: white text pixel -> (250, 245, 230), black -> (0, 0, 0)
dark bubble: white text pixel -> (40, 40, 60), black -> (0, 0, 0)
grey edge on cream: (125, 122, 115)
```

- White × background = background. The white rectangle disappears.
- Black × background = black. The letters stay.
- Grey gives something between. Letters have soft grey edges (*antialiasing*), and they blend correctly.

You get the effect of a mask without building one, in one operation that runs in compiled code.

### 4.2 When it fails

Multiplying can only make a pixel darker. On a dark bubble, black text is invisible, and white text is impossible. The general solution is **alpha compositing**: the text image has a fourth channel, *alpha*, that says how opaque each pixel is. The result is `text × alpha + background × (1 − alpha)`, and it works with every colour.

> 🎯 "I draw the text in black on white and multiply it with the cleaned background. White is neutral in a multiplication and black stays black, so I don't need a mask. It works because speech bubbles are usually light. On a dark bubble I'd need alpha compositing. So it's right for this domain and wrong for a general tool."

### 4.3 A possible colour bug to check

OpenCV stores colours in the order blue, green, red (**BGR**). Pillow uses red, green, blue (**RGB**). The page is loaded with OpenCV. When the program saves the segmented page, it converts BGR to RGB. For the final page, it gives the same array to `Image.fromarray` *without* converting. Read that way, red and blue are exchanged in the final result. In black-and-white manga nobody can see it. **Check in your code:** translate one page with a red area and compare `segmented` with `outputs`. If the colours differ, the fix is `cv2.cvtColor(img, cv2.COLOR_BGR2RGB)` before `Image.fromarray`.

---

## 5. 🎁 The gift: your own TODO already identifies the refactoring

### 5.1 The comment

In `main.py`:

```python
# TODO: add options for differents fonts, differents OCR's, differents
# translators, differents image segmentators, differents contours detectors ...
```

**You wrote that. It describes interchangeable stages, and you arrived at it from the problem and not from a book.**

### 5.2 What the problem is today

`comic_translator.py` imports the five functions directly. Importing the segmentation loads both TensorFlow models from fixed paths at import time. So you can't import the pipeline without TensorFlow and the model files, and you can't test the order of the steps without running all of them.

### 5.3 The solution: ports and adapters

A **port** is an interface that the core program defines in its own words: "I need something that reads text from an image". An **adapter** is a class that fulfils it with a concrete technology: Tesseract. The pipeline knows only the ports. The pattern is explained in `week5_architecture/03_hexagonal_clean_onion.md` §2.

`typing.Protocol` describes such an interface: every class with the right methods fits, without inheriting from anything.

```python
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Protocol

from PIL import Image, ImageChops
from PIL.Image import Image as Picture


@dataclass(frozen=True)
class TextRegion:
    x: int
    y: int
    image: Picture                       # the original lettering, cut out


class Segmenter(Protocol):
    def segment(self, page: Picture) -> tuple[Picture, Picture]: ...   # background, text layer


class TextDetector(Protocol):
    def detect(self, text_layer: Picture) -> Sequence[TextRegion]: ...


class OcrEngine(Protocol):
    def read(self, region: Picture) -> str: ...


class Translator(Protocol):
    def translate(self, texts: Sequence[str], source: str, target: str) -> list[str]: ...


class TextRenderer(Protocol):
    def render(self, text: str, size: tuple[int, int]) -> Picture: ...


class DebugSink(Protocol):
    def emit(self, stage: str, picture: Picture) -> None: ...


class NullSink:
    def emit(self, stage: str, picture: Picture) -> None:
        """Production: keep nothing."""


@dataclass
class ComicTranslator:
    segmenter: Segmenter
    detector: TextDetector
    ocr: OcrEngine
    translator: Translator
    renderer: TextRenderer
    debug: DebugSink

    def translate_page(self, page: Picture, source: str, target: str) -> Picture:
        background, text_layer = self.segmenter.segment(page)
        self.debug.emit("segmented", background)
        self.debug.emit("text", text_layer)

        regions = self.detector.detect(text_layer)
        originals = [self.ocr.read(region.image) for region in regions]
        translations = self.translator.translate(originals, source, target)

        result = background.copy()
        for region, text in zip(regions, translations, strict=True):
            self.debug.emit("detected", region.image)
            lettering = region.image
            if len(text.strip()) > 3:
                lettering = self.renderer.render(text, region.image.size)
            self.debug.emit("results", lettering)
            width, height = region.image.size
            box = (region.x, region.y, region.x + width, region.y + height)
            result.paste(ImageChops.multiply(lettering, background.crop(box)), box)
        return result
```

Read the design decisions:

- **`Translator` receives all texts of a page.** One call has the context of the whole page (§2.5) and needs fewer requests.
- **No type of TensorFlow, OpenCV or Tesseract appears.** The adapters convert to and from Pillow images.
- **`DebugSink` replaces the second method.** A file version writes the images. `NullSink` does nothing. There is one method, so nothing can drift.
- **`zip(..., strict=True)`** raises an error if the translator returns fewer texts than it received.

### 5.4 The three payoffs

1. **Tests without the heavy parts.** With fake stages, the whole flow runs in milliseconds. The tests are in §9, day 5.
2. **Comparison.** Trying another OCR engine means writing one adapter and changing one argument.
3. **Extra behaviour from outside.** A caching translator is a class that has the same method, looks in a dictionary first, and calls the real translator only for new texts. That is the **Decorator** pattern (`week5_architecture/05_design_patterns.md` §2.2).

> 🎯 **The most valuable thing you can say about this project — rehearse it:**
>
> "There's a TODO in the repo where I wrote that I wanted the OCR, the translator, the segmentation and the detector to be swappable. I only knew that the design was too rigid: to try an alternative, I had to edit the pipeline itself.
>
> **What I was describing is ports and adapters.** The pipeline defines small interfaces, and Tesseract or DeepL are adapters behind them.
>
> **The payoff is concrete.** I could test the flow with fakes, while today even the import loads two TensorFlow models. I could compare two OCR engines by changing one argument. And I could wrap the translator in a cache without touching the pipeline.
>
> **It's what I'd do first if I continued the project**, and it's the same refactoring that I led on the payment domain at Bold: pull the infrastructure out of the middle of the logic and define the interfaces from the inside."

**This answer connects** your own code, the pattern, the payoff and your professional work.

---

## 6. Honest critique

| Issue | What to say |
|---|---|
| **Pre-trained segmentation** (§2.2) | *"The segmentation comes from the open-source project SickZil-Machine. My part is the pipeline around it."* |
| **The page method exists twice** (§3.3) | *"One method with an injected debug object."* |
| **Fixed stages** | *"My own TODO says this. Ports and adapters is the fix. The translator already has a parameter for the provider, but the pipeline never passes it."* |
| **`clean_text` does nothing, `is_valid_text` is `len(text) > 3`** | *"Both are marked as TODO. The length check runs on the translation and rejects 'Sí' and 'No'. I'd check the OCR result instead, using the confidence value that Tesseract can return for each word."* |
| **Manual counter `i += 1`** | *"Should be `enumerate`."* Don't say that you had no linter: the repository has `pre-commit` with black, flake8 and others. Plain flake8 doesn't report this pattern. |
| **English → Spanish is fixed in the call** | *"Should be command-line options."* |
| **Paths built by replacing text** | *"Wrong for JPG files and for other folder names. `pathlib` with explicit folders is correct."* |
| **Everything runs in sequence** | *"One page after the other and one web request per bubble. Pages are independent, so they can run in parallel, and the texts of a page belong in one request."* |
| **No error handling** | *"If one request fails, the run stops in the middle of the folder. Each page needs its own `try`, and at the end a report lists the failed pages. The web request also has no timeout."* |
| **No tests** | *"There is a folder for test data and no test code. The ports would make the flow testable."* |
| **No list of dependencies** | *"I'd add a `pyproject.toml` with pinned versions, because TensorFlow versions matter a lot here, and a longer README."* |

Choose three for the interview: the duplicated method, the missing error handling and the missing context in the translation. They show code quality, operations and product quality.

---

## 7. 🎯 The rehearsed answers

### 30-second version

> "It translates comic pages automatically. A pre-trained network separates the lettering from the art, OpenCV finds the text blocks, Tesseract reads them, a translation service translates, and the new text is drawn into the bubble. The interesting part is that five fallible stages run in sequence, so errors add up. The most useful thing I built was a view into every stage, so I could see which one had failed."

### 2-minute version

> "You point it at a folder of comic pages and get them back in Spanish. There are five stages. A network separates the lettering from the art and fills the gaps. OpenCV finds the text blocks. Tesseract reads each one, a translation service translates it, and the new text is drawn and composited into the bubble. The network is pre-trained and comes from an open-source project. My work is the pipeline around it.
>
> **The hard part wasn't one stage, it was that they compound.** Assume each stage is right 90% of the time. Then five stages are right only 59% of the time. And comic lettering is difficult for OCR: decorative fonts, all capitals, short curved lines. When a page comes out wrong, the final image doesn't tell you which stage broke.
>
> **So I made the stages visible.** The program saves every intermediate result: the cleaned page, the text layer, each detected block, each new lettering. The first wrong image shows the failing stage. It's the same idea as tracing a request through several services.
>
> **One detail I like is the compositing.** I draw black text on white and multiply it with the cleaned bubble. White is neutral and black stays, so I don't need a mask. It works because bubbles are light, and on a dark one it would fail.
>
> **What I'd do differently is in the repo as my own TODO:** make the stages swappable. That is ports and adapters. I could test the flow with fakes instead of loading TensorFlow, compare OCR engines, and cache translations. **It's the same refactoring that I later led on the payment domain at Bold.**"

---

## 8. Anticipated follow-ups

| Question | Answer |
|---|---|
| **Did you train the model?** | "No. It's pre-trained, from SickZil-Machine. I integrated it. Training would need many pages with hand-made masks." |
| **Why ML for segmentation instead of thresholding?** | Outlines and shadows are as dark as letters, so brightness can't separate them. "I do use a threshold, one step later, when only the text is left." |
| **What's the accuracy?** | "I never measured it. I judged pages by looking at them, and that's a real gap. I'd label some pages by hand and measure each stage alone." The metrics: for detection, *intersection over union*, the shared area of the found and the true box divided by their combined area. For OCR, the *character error rate*, the number of edits needed to correct the text divided by its length. And each stage gets the *correct* input, otherwise you measure the errors of the stage before. |
| **How would you improve output quality most?** | Translate with context: all texts of a page together, in reading order, with a small list of names. One request per page is also faster. |
| **How would you scale it to 100k pages?** | See the text below the table. |
| **What happens when translated text doesn't fit?** | "Today it is cut off. I'd wrap the words, search the largest font size that fits, stop at a readable minimum and report the box if it still doesn't fit." The code is below. |
| **How would you test this?** | With ports: the flow with fakes, in milliseconds. Each adapter alone with a few labelled images. Two or three complete pages against approved results, with a tolerance for small pixel differences. |
| **What's `ImageChops.multiply` doing?** | `a × b / 255` per channel. White is neutral, black stays black. |
| **Would you use the same architecture again?** | "The pipeline shape, yes, because it matches the problem. The stages would be injected from the start." |

**Scaling to 100,000 pages, step by step.** Pages don't depend on each other. Put one message per page into a **queue**, a list of jobs that many workers read. Make the job **idempotent**, which means that running it twice has the same effect as once: the output name comes from the page number, so a repeated job writes the same file again. Then separate the stages by what they need:

- segmentation needs a GPU and should process several pages per call;
- OCR needs processor cores;
- translation waits for a network, and the provider limits the number of requests, so batch the texts and cache repeated phrases.

Jobs that fail several times go to a separate queue (a *dead-letter queue*) and don't stop the run. **An estimate:** if a page takes 5 seconds, 100,000 pages take 500,000 seconds, almost 6 days with one worker and about 7 hours with 20. The 5 seconds is a guess that you would measure first.

**Fitting text into a box.** If a text fits at some font size, it also fits at every smaller one. So you can use a **binary search**: try the middle size, and keep the upper or the lower half.

```python
from collections.abc import Callable

Measure = Callable[[str, int], float]      # (text, font size) -> width in pixels


def wrap(text: str, size: int, max_width: float, measure: Measure) -> list[str] | None:
    """Put words into lines. None means that one word alone is too wide."""
    lines: list[str] = []
    for word in text.split():
        if measure(word, size) > max_width:
            return None
        if lines and measure(f"{lines[-1]} {word}", size) <= max_width:
            lines[-1] = f"{lines[-1]} {word}"
        else:
            lines.append(word)
    return lines


def fit(text: str, box: tuple[int, int], measure: Measure,
        smallest: int = 8, largest: int = 40) -> tuple[int, list[str]] | None:
    """The largest font size at which the wrapped text fits, found by binary search."""
    width, height = box
    best: tuple[int, list[str]] | None = None
    while smallest <= largest:
        size = (smallest + largest) // 2
        lines = wrap(text, size, width, measure)
        if lines is not None and len(lines) * size * 1.2 <= height:
            best, smallest = (size, lines), size + 1
        else:
            largest = size - 1
    return best


def simple_measure(text: str, size: int) -> float:
    return len(text) * size * 0.6           # assume: every letter is 0.6 × size wide


print(fit("WE HAVE TO GO", (120, 60), simple_measure))
print(fit("TENEMOS QUE IRNOS AHORA MISMO", (120, 60), simple_measure))
print(fit("TENEMOS QUE IRNOS AHORA MISMO", (40, 20), simple_measure))
```

```text
(25, ['WE HAVE', 'TO GO'])
(16, ['TENEMOS QUE', 'IRNOS AHORA', 'MISMO'])
None
```

The longer Spanish text gets a smaller font in the same box. `None` means "report this box to a person". `1.2` is the line height. In the real program, replace `simple_measure` with Pillow: `ImageFont.truetype(path, size).getlength(text)` returns the width in pixels.

---

## 9. This week's work

You need the repository and Python with Pillow. Running the real pipeline also needs TensorFlow, Tesseract, OpenCV and aggdraw (the library that draws the text), and the repository doesn't list their versions. Days 1 to 5 work without that.

```bash
mkdir -p ~/check && cd ~/check
git clone https://github.com/Luispapiernik/Py-Comics-Translator && cd Py-Comics-Translator
uv venv --python 3.12 && uv pip install pillow opencv-python-headless pytest
```

### Day 1: the first stage

1. Read `segment_image()` in `segmenter_model.py` (folder `comic_babel`). Write down what goes in, what comes out, and what happens to a page that is larger than the pixel limit.
2. Read the README as a visitor. It should say in its first lines what the program does, how to run it, and which open-source projects it builds on.

**Check:** you can explain §2.1 and give the answer of §2.2 without the text.

### Day 2: one sentence per module

Read `text_detector.py`, `text_extractor.py`, `translator.py`, `drawer.py` and `comic_translator.py`. For each, write what it receives, what it returns and which library it needs.

<details markdown="1">
<summary><strong>Model answer</strong></summary>

| Module | Receives | Returns | Needs |
|---|---|---|---|
| `segmenter_model.py` | A page as an array | The page without text, the text layer | TensorFlow, OpenCV, two model files |
| `text_detector.py` | The text layer | Boxes with their crops | OpenCV |
| `text_extractor.py` | A crop | A string | pytesseract and the Tesseract program |
| `translator.py` | A string and two languages | The translated string, or the original if nothing came back | `deep_translator`, internet |
| `drawer.py` | A size, a string, a font | A white image with the text | aggdraw, Pillow |
| `comic_translator.py` | Folders, a file name pattern, a font | Files on disk | All of the above |

</details>

### Day 3: draw and experiment

1. Draw the pipeline of §1.1 from memory, with the output of each stage.
2. Run the experiment of §2.3 with gaps of 18, 20 and 22 pixels. Find the gap at which one block becomes two, and explain it with the 20 × 20 square.

**Expected:** one block at 18, two blocks at 20 and 22. Each word grows by about half of the square on each side, so gaps below 20 pixels close.

### Day 4: write the ports

Write the six protocols of §5.3 without looking. **Check:** no type of TensorFlow, OpenCV or Tesseract appears in them, and `Translator` receives a list.

### Day 5: the pipeline with tests

Save the code of §5.3 as `pipeline.py`. Save this as `test_pipeline.py` in the same folder and run `uv run --no-project python -m pytest -q test_pipeline.py`.

```python
from collections.abc import Sequence

from PIL import Image
from PIL.Image import Image as Picture

from pipeline import ComicTranslator, NullSink, TextRegion

WHITE, GREY, BLACK = (255, 255, 255), (100, 100, 100), (0, 0, 0)


class FakeStages:
    """All five stages in one object, with fixed answers."""

    def __init__(self, words: list[str]) -> None:
        self.words = words
        self.stages: list[str] = []

    def segment(self, page: Picture) -> tuple[Picture, Picture]:
        return Image.new("RGB", page.size, WHITE), page

    def detect(self, text_layer: Picture) -> list[TextRegion]:
        return [TextRegion(20 * i, 0, Image.new("RGB", (10, 10), GREY)) for i in range(len(self.words))]

    def read(self, region: Picture) -> str:
        return "HELLO"

    def translate(self, texts: Sequence[str], source: str, target: str) -> list[str]:
        assert (list(texts), source, target) == (["HELLO"] * len(self.words), "en", "es")
        return self.words

    def render(self, text: str, size: tuple[int, int]) -> Picture:
        return Image.new("RGB", size, BLACK)

    def emit(self, stage: str, picture: Picture) -> None:
        self.stages.append(stage)


def run(words: list[str]) -> tuple[Picture, list[str]]:
    fake = FakeStages(words)
    pipeline = ComicTranslator(fake, fake, fake, fake, fake, debug=fake)
    return pipeline.translate_page(Image.new("RGB", (60, 10), WHITE), "en", "es"), fake.stages


def test_translated_text_replaces_the_original() -> None:
    page, _ = run(["HOLA"])
    assert page.getpixel((5, 5)) == BLACK


def test_short_result_keeps_the_original_lettering() -> None:
    page, _ = run(["HOLA", "?!"])
    assert page.getpixel((25, 5)) == GREY


def test_every_stage_can_be_inspected() -> None:
    _, stages = run(["HOLA"])
    assert stages == ["segmented", "text", "detected", "results"]


def test_production_mode_needs_no_folders() -> None:
    fake = FakeStages([])
    pipeline = ComicTranslator(fake, fake, fake, fake, fake, debug=NullSink())
    assert pipeline.translate_page(Image.new("RGB", (5, 5)), "en", "es").size == (5, 5)
```

**Expected:** 4 tests pass in well under a second, without TensorFlow, Tesseract or internet. That is the first payoff of §5.4, and you can now say it from experience.

To bring this into the repository, wrap each existing function in a small adapter class. For example, `TesseractOcr.read` converts the picture to an array and calls `get_text`. This is a real commit and a real talking point.

### Day 6: write

Write two explanations by hand, at most ten sentences each: why errors compound and how you made the stages visible, and how the TODO leads to ports and adapters.

### Day 7: speak

Record both versions of §7, then answer the questions of §8 in random order. Check three things: you say "pre-trained" without being asked, you say "assume" before 90%, and every criticism you name is one that the code shows.

---

## 10. Self-check

1. Name the five pipeline stages and what each produces.
2. Why is comic lettering adversarial for OCR? Give three reasons.
3. What's the compounding-error problem and why does it change what you optimise?
4. What was the observability solution, and what's wrong with how you implemented it?
5. What does `ImageChops.multiply` do and why does it work here? When would it fail?
6. What does your own TODO describe, in Week 5 vocabulary?
7. Name three concrete payoffs of making the stages into ports.
8. Why does translating each bubble independently hurt quality?
9. What's the localisation problem with re-rendering, and how would you handle it?
10. How would you scale this to 100,000 pages?
11. Which part of the pipeline comes from open source, and how do you say it?
12. Why can a threshold find the text in stage 2 but not in stage 1?

<details markdown="1">
<summary><strong>Answers</strong></summary>

**1.** Segment: the page without text and an image with only the text. Detect: a list of boxes with the cropped lettering. OCR: a string per box. Translate: the string in Spanish. Draw and compose: the new text on the cleaned page.

**2.** Decorative or hand-drawn fonts, while OCR engines are mostly made for printed documents. Only capitals, so words have less distinctive shapes. Short, curved lines with words divided by hyphens.

**3.** The success rates of stages in sequence multiply. If you assume 90% for each of five, the whole is right in 59% of the cases. So first find out which stage fails most, and improve that one. Making all of them visible comes before making one of them better.

**4.** Every intermediate image is saved in its own folder, and the first wrong image shows the failing stage. The implementation copies the whole method, the debug copy is the one that always runs, and the folders come from replacing text in the path, which fails for JPG files and other folder names. One method with an injected debug object is better.

**5.** It calculates `a × b / 255` for each channel. White is neutral and black stays black, so black text on white lands on the background without a mask. It fails on dark bubbles, because a multiplication can only make pixels darker.

**6.** Interchangeable implementations of each stage: Strategy for one stage, ports and adapters for the program.

**7.** The flow can be tested with fakes and without TensorFlow. Two OCR engines can be compared by changing one argument. A cache can wrap the translator without a change in the pipeline.

**8.** Sentences continue across bubbles, and the translator doesn't know who speaks to whom. In Spanish this affects *tú* or *usted* and the gender of adjectives, so the same character changes style. Send all texts of a page together, in reading order.

**9.** The translation is usually longer and the bubble has a fixed size. Wrap the words, find the largest font size that fits with a binary search, stop at a readable minimum, and report boxes that still don't fit.

**10.** One job per page in a queue, with many workers. Jobs are idempotent. Segmentation runs in batches on a GPU, OCR on processor cores, and translations are batched, cached and limited to the provider's rate. Failed pages go to a separate queue.

**11.** The segmentation comes from the open-source project SickZil-Machine. Say it early, in one sentence, and continue with your part: the pipeline around it.

**12.** In stage 1 the page still has outlines and shadows that are as dark as the letters. In stage 2 the drawing is gone, and everything dark is text.

</details>
