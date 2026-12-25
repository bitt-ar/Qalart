# Throwaway Prototype Layer — Responsive Shell (Wayfinder Ticket #10)

- **Question settled:** How should Qalart's *Forest Garden Ashop × Cozy + Animate UI* shell adapt across `320px`, `390px`, `768px`, and `1100px+` Android phones, foldables, and counter tablets without breaking layouts or losing its visual craft?
- **Tested Variants (`?variant=A|B|C` applied directly over local `qalart-app.html`):**
  - `A`: Adaptive `82px` Side Navigation Rail + Tablet Split-Pane POS + Centered Modal Sheets
  - `B`: Permanent Docked Side Drawer (no bottom bar on `1100px`) + Split-Pane POS + Anchored Side Sheet
  - `C`: Consistent Centered Floating Pill Bottom Dock (`440px`) retaining the real Curved Radial Arc `+` FAB + Tablet Split-Pane POS + Centered Modal Sheets
- **Winning Verdict:** **Variant C**.
