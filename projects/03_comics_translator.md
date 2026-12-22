# P-Week 3 — Py-Comics-Translator

> **Repo:** [Py-Comics-Translator](https://github.com/Luispapiernik/Py-Comics-Translator)
> **Pair with:** Main program Week 5 (hexagonal, ports and adapters).
>
> **This is the project your CV highlights** — *"Automated media translation using OCR and TensorFlow… showcases the ability to stitch together complex, heterogeneous libraries into a seamless, user-friendly product."* Expect it to be asked about by name.
>
> **And it has a gift in it:** your own TODO comment already identifies the exact refactoring that Week 5 teaches. Using that is one of the strongest moves available to you in this interview.

---

## 1. What it is

Given a folder of comic book pages in one language, it produces the same pages with the dialogue translated — text detected, removed, translated, and re-drawn back into the speech bubbles.

**It's a five-stage computer-vision and NLP pipeline:**

```
   input page (image)
        │
        ▼
┌───────────────────┐
│ 1. SEGMENT        │  segmenter_model.segment_image()
│    ML model       │  → (img_without_text, img_with_text)
└───────┬───────────┘     splits art from lettering; inpaints the bubbles
        │
        ▼
┌───────────────────┐
│ 2. DETECT         │  text_detector.detect_text()
│    contours       │  → [((x, y, w, h), cropped_region), ...]
└───────┬───────────┘     bounding boxes per text block
        │
        ▼  (for each box)
┌───────────────────┐
│ 3. OCR            │  text_extractor.get_text()
│                   │  → str
└───────┬───────────┘
        │
        ▼
┌───────────────────┐
│ 4. TRANSLATE      │  translator.translate(src, tgt)
│                   │  → str
└───────┬───────────┘
        │
        ▼
┌───────────────────┐
│ 5. RENDER + COMPOSITE
│    drawer.get_drawed_text() → text image sized to the box
│    ImageChops.multiply(drawn, background) → blend
│    paste back at (x, y)
└───────────────────┘
        │
        ▼
   translated page
```

> 🎯 **The opening:** "It automatically translates comic book pages — you point it at a folder and it gives you back the same pages with the dialogue in another language. It's a five-stage pipeline: an ML model segments the page into art and lettering and inpaints the bubbles, contour detection finds the text blocks, OCR reads them, a translator translates, and then the text is re-rendered and composited back into the original bubble.
>
> **The thing that made it genuinely hard is that every stage is fallible and the errors compound.** If segmentation leaves a smear of the original lettering, OCR reads garbage; if OCR reads garbage, you translate garbage; and the output looks broken in a way that's hard to attribute to a stage. So most of the engineering was about making the pipeline *observable* rather than about any individual stage."

**That last point is the strongest thing you can say about this project**, and it's directly supported by the code — see §3.

---

## 2. Why each stage is hard (the domain knowledge)

Be able to say something specific about each. This is what separates "I called a library" from "I understood the problem."

**1. Segmentation.** Comic pages have no fixed layout — bubbles are irregular, text overlaps art, sound effects are stylised and *shouldn't* be translated. A rules-based approach fails immediately, which is why it's an ML model. The model has to output both a clean background (with text removed and the gap plausibly filled) and a text mask.

**2. Detection.** Contour detection on the text mask gives bounding rectangles. The failure modes are real: adjacent bubbles merging into one box, a single bubble splitting across lines, and multi-line text where line grouping matters.

**3. OCR.** Comic lettering is the adversarial case for OCR — hand-lettered or stylised fonts, ALL CAPS (which loses the case signal OCR models rely on), curved baselines, low contrast over art, and heavy punctuation.

**4. Translation.** Comics are the hard case for MT: heavy idiom, onomatopoeia, sentence fragments split across bubbles, and no surrounding context because each bubble is translated independently. **That last one is a real architectural limitation of the design and worth admitting.**

**5. Re-rendering.** The translated text is a *different length* than the original — this is the classic localisation problem. Spanish is typically 15–25% longer than English. You have a fixed-size bubble and variable-length text, so you need font sizing, line wrapping, and possibly a fallback.

> **"The compounding-error problem is what I'd emphasise. Each stage has maybe 90% accuracy on comic-specific input, and five stages at 90% is under 60% end to end. So the useful engineering question wasn't 'how do I make OCR better' — it was 'how do I see which stage failed on which panel.'"**

---

## 3. The observability decision — your best story here

Look at what `for_test_translate_single_page` actually does:

```python
def for_test_translate_single_page(self, input_filename, output_filename):
    """This carries out the translation process, but saves checkpoints in between."""
    img_without_text, img_with_text = segment_image(img_to_translate)

    imgutils.save(output_filename.replace("outputs", "segmented"), img_without_text)
    imgutils.save(output_filename.replace("outputs", "text"), img_with_text)

    for (x, y, width, height), cropped in rects:
        ...
        drawed_text.save(output_filename.replace("outputs", "detected").replace(".png", f"_{i}.png"))
        ...
        drawed_text.save(output_filename.replace("outputs", "results").replace(".png", f"_{i}.png"))
```

**There are two versions of the same method:** `translate_single_page` (clean) and `for_test_translate_single_page` (identical, but writing every intermediate artefact to a parallel directory tree — `segmented/`, `text/`, `detected/`, `results/`).

> 🎯 **"The debugging insight was that in a multi-stage vision pipeline you cannot debug from the final output. If a page comes out wrong, the image tells you nothing about *which* stage broke — bad segmentation, a missed contour, garbage OCR, and a bad translation all produce a page that just looks wrong.
>
> So I built a version that dumps every intermediate to a parallel directory tree — the segmented background, the extracted text layer, each detected crop, each rendered replacement. Then when a page fails you open four directories side by side and the failing stage is immediately obvious.
>
> **That's essentially structured logging for images.** It's the same instinct as correlation IDs in a distributed trace: when a request crosses five services, the final error tells you nothing, so you instrument each hop.
>
> **What I'd criticise about my implementation is having it as a duplicated method.** Two near-identical methods will drift — and looking at the code now they already have, because the test version has a bug the clean one doesn't. The right design is one method with a `debug_sink` collaborator injected: a no-op implementation in production, a filesystem-writing one when debugging. **That's dependency injection, and it's the same fix as making the pipeline stages into ports.**"

### ⚠️ The drift bug — find it yourself and own it

Compare the two methods carefully. In `for_test_translate_single_page`:

```python
drawed_text = Image.fromarray(cropped).convert("RGB")
drawed_text.save(...)          # ← saves the ORIGINAL crop, labelled "detected"
target_image = img_without_text.crop(...)
if self.is_valid_text(string):
    drawed_text = get_drawed_text(...)   # ← only NOW does it become the rendered text
```

The variable `drawed_text` holds the *original crop* at the point it's saved to `detected/`, then gets reassigned to the actual drawn text. **The naming is misleading and the two methods have already diverged in exactly the way duplication predicts.** Owning this is much stronger than hoping nobody looks.

---

## 4. The compositing trick

```python
target_image = img_without_text.crop((x, y, x + width, y + height))
drawed_text  = get_drawed_text((width, height), string, self.font)
target_image = ImageChops.multiply(drawed_text, target_image)
img_without_text.paste(target_image, (x, y))
```

**`ImageChops.multiply` multiplies pixel values channel-wise, normalised to [0,1].** The consequence:

- **White (255) × background = background** — white areas of the text image are transparent
- **Black (0) × background = black** — the glyphs come through solid

**So rendering black text on a white canvas and multiplying gives you free masking.** No alpha channel, no explicit mask, no per-pixel loop.

> "Rather than build an alpha mask, I render the translated text as black on white and multiply it against the cleaned bubble region. Multiply blend means white is identity and black dominates — so the glyphs land and the background shows through everywhere else, in one vectorised operation. It's a trick from image compositing, and it's a nice example of choosing the right *operation* instead of writing a loop.
>
> **The limitation is that it only works because comic bubbles are near-white.** Over a dark or textured bubble, multiply would darken the whole region. A proper alpha composite would be more general — this was the right call for the specific domain and would be wrong in a more general tool."

**Volunteering the limit of your own trick is the senior move.**

---

## 5. 🎁 The gift: your own TODO already identifies the refactoring

In `main.py`:

```python
# TODO: add options for differents fonts, differents OCR's, differents
# translators, differents image segmentators, differents contours detectors ...
```

**You wrote that comment. It is a description of the Strategy pattern and ports-and-adapters, arrived at from the problem rather than from a book.**

> 🎯 **This is the single highest-value thing you can say about this project — rehearse it:**
>
> "There's a TODO in this repo where I wrote that I wanted to make the OCR, the translator, the segmenter, and the contour detector all swappable. At the time I just knew the design was too rigid — I'd hardcoded Tesseract and one translation backend and one segmentation model, and every time I wanted to try an alternative I was editing the pipeline itself.
>
> **What I was describing, without having the vocabulary for it, is ports and adapters.** Each stage should be an interface the pipeline defines — `TextDetector`, `OcrEngine`, `Translator`, `Segmenter` — with concrete adapters behind them. The pipeline orchestrates and never knows which implementation it has.
>
> **The payoff would be immediate and concrete, which is what makes it worth doing rather than architecture for its own sake.** First, testability: right now I can't test the pipeline without running a TensorFlow model and hitting a translation API. With a port I inject a stub OCR that returns a fixed string and test the whole flow in milliseconds. Second, comparison: swapping Tesseract for EasyOCR to compare accuracy becomes a one-line change instead of a refactor. Third, cost — translation APIs are paid per call, so a caching adapter wrapping the real one is a decorator, and it's free to add if the boundary exists.
>
> **This is genuinely what I'd do first if I picked the project up again**, and it's the same refactoring I led on the payment domain at Bold — pull the infrastructure out from the middle of the logic and define the interfaces from the inside."

**That answer connects: your own code → the pattern → the concrete payoff → your professional work.** That's a 4/4.

### What the refactored version looks like

```python
# --- ports: defined by the pipeline, in its own language ---
class Segmenter(Protocol):
    def segment(self, page: Image) -> tuple[Image, Image]: ...

class TextDetector(Protocol):
    def detect(self, text_layer: Image) -> list[TextRegion]: ...

class OcrEngine(Protocol):
    def read(self, region: Image) -> str: ...

class Translator(Protocol):
    def translate(self, text: str, *, source: Lang, target: Lang) -> str: ...

class TextRenderer(Protocol):
    def render(self, text: str, size: Size) -> Image: ...

class DebugSink(Protocol):
    def emit(self, stage: str, page_id: str, image: Image) -> None: ...

# --- the pipeline: orchestration only, zero knowledge of implementations ---
class ComicTranslator:
    def __init__(self, segmenter, detector, ocr, translator, renderer,
                 debug: DebugSink = NullSink()):
        ...

    def translate_page(self, page: Image) -> Image:
        background, text_layer = self._segmenter.segment(page)
        self._debug.emit("segmented", page.id, background)      # ← one method, no duplication
        for region in self._detector.detect(text_layer):
            raw = self._ocr.read(region.image)
            translated = self._translator.translate(raw, source=EN, target=ES)
            ...
```

**Notice this kills three problems at once:** the duplicated debug method (one `DebugSink`), the hardcoded backends (ports), and the untestability (inject fakes). **One refactoring, three payoffs — that's how you argue for it.**

---

## 6. Honest critique

| Issue | Your assessment |
|---|---|
| **Two near-identical `translate_*_page` methods** | *"Duplication that has already drifted — there's a naming bug in the test version. Should be one method with an injected debug sink."* |
| **Hardcoded stages** | *"My own TODO says this. Ports and adapters is the fix."* |
| **`clean_text` is a no-op**, `is_valid_text` is `len(text) > 3` | *"Both are stubs I flagged and never finished. Text cleaning after OCR genuinely matters — you get stray punctuation, `l`/`I`/`1` confusion, and broken hyphenation. A length check as a validity heuristic is nearly useless; a dictionary check or a language-ID model would be the real answer."* |
| **`for` loop with a manual `i += 1` counter** | *"Should be `enumerate`. Small, but it's the kind of thing a linter catches and I didn't have one configured."* |
| **Source and target languages hardcoded** to english→spanish in the call | *"Should be CLI arguments. The README TODO admits this."* |
| **String-replacement path manipulation** — `output_filename.replace("outputs", "segmented")` | *"Fragile. If any part of the path contains the word 'outputs' it corrupts silently. `pathlib` with an explicit directory structure is correct."* |
| **No batching / fully sequential** | *"Each page is processed alone, and each bubble is a separate translation API call. Pages are independent so they'd parallelise trivially, and translation calls should be batched — most APIs accept arrays and it's far cheaper per call."* |
| **Each bubble translated without context** | *"A real quality limitation, not just a code one. Dialogue spans bubbles, so translating each independently loses context and produces inconsistent register and pronoun choices. Passing the page's text as context, or translating the whole page's dialogue in one request, would improve output quality substantially."* |
| **No tests, no error handling** | *"If OCR or the translation API throws, the whole run dies mid-folder with partial output. Needs per-page isolation and a failure report."* |

---

## 7. 🎯 The rehearsed answers

### 30-second version
> "It automatically translates comic book pages — segments the page to separate lettering from art and inpaint the bubbles, detects text regions, OCRs them, translates, and composites the new text back in. The interesting engineering was that it's five fallible stages in sequence, so errors compound, and most of the work was making the pipeline observable enough to tell which stage failed."

### 2-minute version
> "You point it at a folder of comic pages and it gives them back translated. Five stages: an ML model separates art from lettering and inpaints the bubbles; contour detection finds the text blocks; OCR reads each one; a translator translates; and the new text is rendered and composited back into the bubble.
>
> **The hard part wasn't any individual stage — it was that they compound.** Each stage is maybe 90% accurate on comic input, which is adversarial for OCR specifically because lettering is stylised, all-caps, and sits over artwork. Five stages at 90% is under 60% end to end, and when a page comes out wrong the output image tells you nothing about which stage broke.
>
> **So the main engineering effort went into observability.** I built a mode that dumps every intermediate artefact to a parallel directory tree — the segmented background, the text layer, each detected crop, each rendered replacement. Then a failure is diagnosable by opening four folders side by side. It's structured logging for a vision pipeline, and the instinct is the same as correlation IDs in a distributed trace.
>
> **One detail I like is the compositing.** Rather than build alpha masks, I render the translated text black-on-white and use a multiply blend against the cleaned bubble — white is identity under multiply and black dominates, so the glyphs land and the background shows through, in one vectorised operation. It works because comic bubbles are near-white; over a dark bubble it would fail, so it's domain-specific rather than general.
>
> **What I'd do differently is in the repo as a TODO I wrote at the time.** I noted that I wanted the OCR, translator, segmenter, and detector all swappable. What I was describing without knowing the term is ports and adapters — each stage becomes an interface the pipeline defines, with concrete adapters behind it. The payoff is concrete: I could test the pipeline with a stub OCR in milliseconds instead of loading TensorFlow, swap OCR engines to compare accuracy in one line, and wrap the paid translation API in a caching decorator. **It's the same refactoring I later led on the payment domain at Bold** — pull infrastructure out of the middle and define the interfaces from the inside."

---

## 8. Anticipated follow-ups

| Question | Answer |
|---|---|
| **Why ML for segmentation instead of thresholding?** | Comic layouts are unconstrained — irregular bubbles, text over art, stylised sound effects that shouldn't be touched. Rules break immediately on the variety. |
| **What's the accuracy?** | I never measured it properly, which is the honest answer and a real gap. To do it right I'd need a labelled set of pages with ground-truth text and measure per stage — OCR character error rate, detection IoU — because an end-to-end number wouldn't tell you where to invest. |
| **How would you improve output quality most?** | Translate with context. Right now each bubble goes to the API alone, so dialogue spanning bubbles loses coherence and register. Sending the page's dialogue together would fix consistency and is also cheaper per call. |
| **How would you scale it to 100k pages?** | Pages are independent — embarrassingly parallel, same as the Mandelbrot. A queue with worker processes, batch the translation calls, and cache aggressively since comics repeat phrases heavily. Then the bottleneck is the GPU for segmentation, which wants real batching rather than per-page inference. |
| **What happens when translated text doesn't fit?** | The core localisation problem — Spanish runs 15–25% longer than English. Current handling is weak. Proper approach is progressive font scaling with a minimum, then line-wrapping, then a fallback like ellipsis or an overflow report. |
| **How would you test this?** | With ports in place: stub every stage and test orchestration in milliseconds. Then per-stage tests with a small labelled fixture set. Then golden-image tests with a perceptual-difference tolerance for the compositing. |
| **What's `ImageChops.multiply` doing?** | Channel-wise pixel multiply normalised to [0,1]. White is identity, black dominates — free masking without an alpha channel. |
| **Would you use the same architecture again?** | The pipeline shape yes — it matches the problem. But with the stages as injected ports from the start, and one method with a debug sink rather than a duplicated test variant. |

---

## 9. This week's work

| Day | Work |
|---|---|
| **1** | Read `comic_translator.py` line by line. **Find the drift bug between the two methods yourself.** |
| **2** | Read `segmenter_model.py`, `text_detector.py`, `text_extractor.py`, `translator.py`, `drawer.py`. One sentence each on what it does and what it depends on. |
| **3** | **Draw the pipeline diagram from memory.** You must be able to whiteboard this. |
| **4** | Write the port `Protocol`s from §5. Don't implement — just the interfaces. 30 minutes. |
| **5** | Refactor the two duplicated methods into one with a `DebugSink`. **This is a real commit and a real talking point.** |
| **6** | Write the "compounding error" and "TODO → ports" explanations out longhand. |
| **7** | Record both versions. Drill §8. |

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
