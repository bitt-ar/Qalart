# Shop home, lines 26..50: review of `t3/v3-shop-home-lines-26-50-deepseek` (761d924)

Measured again by the reviewer: 948/950, every line at 96% or more. Merged into `feat/v3-store`.

Changed by the reviewer after the merge, because the picture was matched at the cost of the app:
- List view: the big number is `Digits` again (rolls on a call, travels to the order page), with a smaller size for 4 to 6 characters.
- The filter menu closes with the Back button.
- Sales in the "today" row use the app's money formatter in every language.
- With no queue, the title opens the queue directory again; it had become a button that does nothing.
- Blocked devices: the sub-queue name is back beside the guest, the date follows the language (28/12 in Arabic), a missing reason leaves no empty line. No counts on the chips, as in the design.
- Block sheet: the device tag is back; it is the only thing that tells two nameless guests apart.
- The guest pictures under the stage are tabs again for screen readers.

Accepted differences: 32, 35, 36 (number split into digits), 44, 45 (device tag), 46 (date order, sub-queue name), 50 (real invitation count).

Still open: real touch on an emulator.
