# Project Q&A Bank

> **How to use:** from P-Week 3 onward, drill 20 questions a day, cold, out loud, in English. Have someone pick at random. **Under 60 seconds each** unless marked otherwise.
>
> **Score yourself:** ✅ fluent · ⚠️ correct but hesitant · ❌ couldn't answer. **Anything not ✅ goes back into tomorrow's drill.**

---

## A. Opening and framing (10)

1. Tell me about a project you're proud of. *(2 min)*
2. What's the most technically interesting thing you've built? *(2 min)*
3. What else have you built? *(45 s)*
4. Why do you build side projects?
5. What's the common thread across your projects?
6. Which project taught you the most?
7. Which are you least proud of?
8. What would you show a junior engineer?
9. Is any of this used by anyone else?
10. How do you decide what to build?

---

## B. Fractales (20)

11. Walk me through the fractal generator. *(2 min)*
12. Why are the three fractals architecturally different?
13. Why multiprocessing rather than threading?
14. How did you verify threads wouldn't help?
15. What does `Pool.imap` default its chunksize to? Why does that matter?
16. What numbers did you measure with and without chunking?
17. What are the two opposing forces determining chunksize?
18. Why is Mandelbrot load-imbalanced?
19. Explain the symmetry optimisation and why it's mathematically valid.
20. Why does the odd-height case need `array[(height & 1):]`?
21. Why compare `x²+y²` against `r²` instead of computing the modulus?
22. Why expand the complex arithmetic manually instead of using `complex`?
23. What is the smooth-colouring formula doing?
24. Why `CartesianImage` for Barnsley but `CartesianArray` for Mandelbrot?
25. What pattern is that? *(Strategy / one port two adapters)*
26. Critique the `__getattr__` proxy in `CartesianImage`.
27. Why is Barnsley inherently sequential? Could you parallelise it at all?
28. What's the worst code in the repo?
29. How would you make this dramatically faster?
30. How would you test a fractal renderer?

---

## C. PyCellsLib (20)

31. Walk me through the cellular automaton framework. *(2 min)*
32. Name the five abstract base classes and each one's responsibility.
33. Why start from the mathematical definition rather than from Conway's Life?
34. Why five classes instead of two or one?
35. Explain simultaneous update. Why is in-place update wrong?
36. Why is that a race condition with no concurrency involved?
37. Why does `flip()` swap roles rather than contents?
38. What's the connection to MVCC?
39. Why are there non-updatable border cells?
40. What two benefits does the ghost-cell border give you?
41. What's the HPC pattern that resembles?
42. Why is a neighbourhood a boolean mask rather than a function?
43. What are cell "attributes" and why did you add them?
44. What did the attributes extension cost you?
45. Which SOLID principles does this embody? Point at specific code.
46. What proves the framework boundary is real?
47. What happens if a user's `Rule` is stateful?
48. How would you parallelise the simulation?
49. What's the biggest performance improvement available?
50. Why might `Protocol` be better than `ABCMeta` here?

---

## D. Comics Translator (20)

51. Walk me through the comic translator. *(2 min)*
52. Name the five stages and what each produces.
53. Why an ML model for segmentation rather than thresholding?
54. Why is comic lettering hard for OCR? Three reasons.
55. What's the compounding-error problem?
56. How did that change what you optimised?
57. What was your observability solution?
58. What's wrong with how you implemented it?
59. There are two nearly identical methods — what's the bug that crept in?
60. What does `ImageChops.multiply` do and why does it work?
61. When would that compositing trick fail?
62. Your TODO says you wanted swappable OCRs and translators. What pattern is that?
63. Name three concrete payoffs of making the stages into ports.
64. Show me the port interfaces you'd define.
65. What accuracy did you achieve?
66. How would you measure it properly?
67. Why does translating each bubble independently hurt quality?
68. What's the localisation problem with re-rendering, and how would you handle it?
69. How would you scale this to 100,000 pages?
70. How would you test this?

---

## E. AlgebraicObject and the interpreter (15)

71. Tell me about the algebraic structures project. *(90 s)*
72. Why is Semigroup→Monoid→Group a *correct* use of inheritance?
73. How does that differ from the Square/Rectangle problem?
74. Give three methods where the subclass has a cheaper implementation.
75. What theorem makes `cancellable` O(1) in a monoid?
76. Why is aggressive caching safe here? What would break it?
77. Give an example of one cached result short-circuiting another.
78. Why validate associativity at construction despite O(n³)?
79. Why is there no `inverses()` method on `Group`?
80. What's the trade-off of validating everything at construction?
81. Tell me about the Turing machine interpreter. *(45 s)*
82. Name the stages of an interpreter pipeline.
83. Recursive descent — why, and what are its limits?
84. Tree-walking vs bytecode VM. Which does CPython use?
85. How does that project connect to your Python work?

---

## F. Small projects (8)

86. What's actually interesting about Snake?
87. What habit does the serialisable board demonstrate?
88. Why does the Cellular-automatons repo matter?
89. What pattern is Lolcat's injectable dictionary?
90. Tell me about AgarIO.
91. What are the two hard problems in an Agar.io clone?
92. Why do all your projects have elaborate CLIs?
93. Why don't any of these have tests?

---

## G. Cross-cutting — the ones that actually differentiate (17)

94. How do you approach a performance problem? *(→ Fractales symmetry, then measurement)*
95. Tell me about a bug that was hard to find. *(→ simultaneous update, or the pipeline stage attribution)*
96. How do you decide between abstraction and simplicity? *(→ PyCellsLib five ABCs vs the games' single files)*
97. When is inheritance the right tool? *(→ AlgebraicObject)*
98. When is it the wrong tool? *(→ mixins in Fractales' CLI vs composition elsewhere)*
99. How do you know an abstraction is correct? *(→ the separate repo)*
100. How do you make something debuggable? *(→ comics intermediates, Snake state dumps)*
101. Tell me about a time you chose the wrong approach. *(→ multiprocessing over NumPy)*
102. How do you decide when a project is done?
103. What's your engineering philosophy? *(→ the five themes)*
104. What have you changed your mind about?
105. How has your physics background shaped how you engineer?
106. What do you do when you don't know how to start?
107. How do you balance learning versus shipping?
108. Which of these projects most resembles your professional work? Why?
109. What would you do differently across all of them?
110. If you had a month on any one of these, which and what?

---

## Scoring

| Section | ✅ | ⚠️ | ❌ |
|---|---|---|---|
| A. Framing | | | |
| B. Fractales | | | |
| C. PyCellsLib | | | |
| D. Comics | | | |
| E. Algebraic / interpreter | | | |
| F. Small | | | |
| G. Cross-cutting | | | |

**Targets:**

- **Sections B–E: ≥ 90% ✅.** These are *your* projects — hesitation here reads as fabrication, which is worse than not mentioning them.
- **Section G: ≥ 80% ✅.** This is the section that actually differentiates candidates, because it requires routing rather than recall.
- **Question 101 must be ✅.** "Tell me about a time you chose the wrong approach" is where seniority shows, and you have a genuinely good answer: multiprocessing taught you the constraint, NumPy would have been faster, and you can say both without defensiveness.
