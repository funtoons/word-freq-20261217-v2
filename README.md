# Fastest Top-10 Word Frequency Sprint

[![make.fun](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/c/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/funtoons/word-freq-20261217-v2/rank.svg)](https://make.fun/c/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/funtoons/word-freq-20261217-v2/reward.svg)](https://make.fun/c/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

Entry for the [make.fun bounty](https://make.fun/c/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636):
find the ten most frequent words in a text (count descending, ties in
ascending lexicographic order) as fast as possible in Node.js.

Design: one byte scan of the input buffer; words up to 12 letters pack
5 bits per letter into two integers and count in a custom open-addressing
hash table with interleaved slots and zero allocation per word; longer
words use a second table keyed by offset/length/hash with full byte
comparison. A partial selection keeps only the current top 10.
