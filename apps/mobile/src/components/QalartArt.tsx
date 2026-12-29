// AUTO-GENERATED from E:\code\Qalart\qalart-app.html
// Pure React.createElement AST renderer — ZERO raw HTML injection!
import React, { useId } from 'react';

export type SvgNode =
  | string
  | readonly [
      tag: string,
      attrs: Readonly<Record<string, unknown>>,
      children?: readonly SvgNode[],
    ];

function renderSvgNode(
  node: SvgNode,
  key: string | number,
  replaceText?: (text: string) => string,
): React.ReactNode {
  if (typeof node === 'string') return replaceText ? replaceText(node) : node;
  const [tag, attrs, children] = node;
  const props: Record<string, unknown> = { ...attrs, key };
  if (!children || children.length === 0) {
    return React.createElement(tag, props);
  }
  return React.createElement(
    tag,
    props,
    children.map((child, idx) => renderSvgNode(child, idx, replaceText)),
  );
}

function renderRootSvg(
  ast: SvgNode,
  overrides: Record<string, unknown> = {},
  replaceText?: (text: string) => string,
): React.ReactElement {
  if (typeof ast === 'string') {
    throw new Error('Expected SVG root tuple');
  }
  const [tag, attrs, children] = ast;
  const props: Record<string, unknown> = { ...attrs, ...overrides };
  if (!children || children.length === 0) {
    return React.createElement(tag, props);
  }
  return React.createElement(
    tag,
    props,
    children.map((child, idx) => renderSvgNode(child, idx, replaceText)),
  );
}

export const QALART_ICONS_AST = {
  "palette": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M12 3.5a8.5 8.5 0 1 0 0 17c1.3 0 1.900-.9 1.600-1.9-.4-1.3.3-2.3 1.700-2.3h2.200c1.700 0 3-1.200 3-3.400C20.500 7.400 16.700 3.500 12 3.500z"
        }
      ],
      [
        "path",
        {
          "d": "M7.6 12.3h.01M9.6 8.4h.01M14 7.8h.01"
        }
      ]
    ]
  ],
  "menu": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M4 7h16M4 12h16M4 17h10"
        }
      ]
    ]
  ],
  "close": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M6 6l12 12M18 6 6 18"
        }
      ]
    ]
  ],
  "back": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M19.5 12h-15M11 5.5 4.5 12l6.5 6.5"
        }
      ]
    ]
  ],
  "chevron_right": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M9 5.5 15.5 12 9 18.5"
        }
      ]
    ]
  ],
  "chevron_down": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M5.5 9 12 15.5 18.5 9"
        }
      ]
    ]
  ],
  "bell": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M6 9.5a6 6 0 0 1 12 0c0 4.6 1.8 6.6 2.6 7.5.4.4.1 1-.5 1H4.9c-.6 0-.9-.6-.5-1 .8-.9 2.6-2.9 2.6-7.5Z"
        }
      ],
      [
        "path",
        {
          "d": "M10.2 20.3a2 2 0 0 0 3.6 0"
        }
      ]
    ]
  ],
  "bell_off": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M4 4l16 16"
        }
      ],
      [
        "path",
        {
          "d": "M8.6 4.3A6 6 0 0 1 18 9.5c0 2 .4 3.7 1 4.9"
        }
      ],
      [
        "path",
        {
          "d": "M6.2 6.9c-.2.8-.2 1.7-.2 2.6 0 4.6-1.8 6.6-2.6 7.5-.4.4-.1 1 .5 1h12"
        }
      ],
      [
        "path",
        {
          "d": "M10.2 20.3a2 2 0 0 0 3.6 0"
        }
      ]
    ]
  ],
  "plus": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M12 5v14M5 12h14"
        }
      ]
    ]
  ],
  "minus": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M5 12h14"
        }
      ]
    ]
  ],
  "search": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "circle",
        {
          "cx": "11",
          "cy": "11",
          "r": "6.5"
        }
      ],
      [
        "path",
        {
          "d": "M15.8 15.8 20.5 20.5"
        }
      ]
    ]
  ],
  "filter": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M4 5.5h16l-6.2 7.4v5.2l-3.6 1.7v-6.9L4 5.5Z"
        }
      ]
    ]
  ],
  "copy": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "rect",
        {
          "x": "9",
          "y": "9",
          "width": "11",
          "height": "11",
          "rx": "3"
        }
      ],
      [
        "path",
        {
          "d": "M5 15V6.5A2.5 2.5 0 0 1 7.5 4h8"
        }
      ]
    ]
  ],
  "check": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M5 12.5 9.5 17 19 7.5"
        }
      ]
    ]
  ],
  "qr": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "rect",
        {
          "x": "4",
          "y": "4",
          "width": "6.5",
          "height": "6.5",
          "rx": "1.6"
        }
      ],
      [
        "rect",
        {
          "x": "13.5",
          "y": "4",
          "width": "6.5",
          "height": "6.5",
          "rx": "1.6"
        }
      ],
      [
        "rect",
        {
          "x": "4",
          "y": "13.5",
          "width": "6.5",
          "height": "6.5",
          "rx": "1.6"
        }
      ],
      [
        "path",
        {
          "d": "M6.7 6.7h1.1v1.1H6.7zM16.2 6.7h1.1v1.1h-1.1zM6.7 16.2h1.1v1.1H6.7z",
          "fill": "currentColor",
          "stroke": "none"
        }
      ],
      [
        "path",
        {
          "d": "M13.7 13.7h2.6v2.6h-2.6zM18.4 13.7h1.2M13.7 18.4h2.2M18.4 18.9h1.2"
        }
      ]
    ]
  ],
  "scan": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M4 8.5V6.5A2.5 2.5 0 0 1 6.5 4h2M15.5 4h2A2.5 2.5 0 0 1 20 6.5v2M20 15.5v2a2.5 2.5 0 0 1-2.5 2.5h-2M8.5 20h-2A2.5 2.5 0 0 1 4 17.5v-2"
        }
      ],
      [
        "path",
        {
          "d": "M4 12h16"
        }
      ]
    ]
  ],
  "calendar": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "rect",
        {
          "x": "4",
          "y": "5.5",
          "width": "16",
          "height": "14.5",
          "rx": "3.5"
        }
      ],
      [
        "path",
        {
          "d": "M4 10.5h16M8.5 3.5v4M15.5 3.5v4M8 14.5h2.5M13.5 14.5H16"
        }
      ]
    ]
  ],
  "clock": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "circle",
        {
          "cx": "12",
          "cy": "12",
          "r": "8.5"
        }
      ],
      [
        "path",
        {
          "d": "M12 7.5V12l3 2"
        }
      ]
    ]
  ],
  "users": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "circle",
        {
          "cx": "9",
          "cy": "8.5",
          "r": "3.5"
        }
      ],
      [
        "path",
        {
          "d": "M3 19.5c0-3.3 2.7-5.7 6-5.7s6 2.4 6 5.7"
        }
      ],
      [
        "path",
        {
          "d": "M15.5 5.2a3.5 3.5 0 0 1 0 6.6M17 13.9c2.4.6 4 2.7 4 5.1"
        }
      ]
    ]
  ],
  "user": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "circle",
        {
          "cx": "12",
          "cy": "8.5",
          "r": "4"
        }
      ],
      [
        "path",
        {
          "d": "M4.5 20c0-3.9 3.4-6.6 7.5-6.6s7.5 2.7 7.5 6.6"
        }
      ]
    ]
  ],
  "store": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M4 10.5 5.2 5h13.6L20 10.5"
        }
      ],
      [
        "path",
        {
          "d": "M4 10.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0"
        }
      ],
      [
        "path",
        {
          "d": "M5.5 12.5v7h13v-7"
        }
      ],
      [
        "path",
        {
          "d": "M9.5 19.5v-4.5h5v4.5"
        }
      ]
    ]
  ],
  "settings": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "circle",
        {
          "cx": "12",
          "cy": "12",
          "r": "6.4"
        }
      ],
      [
        "circle",
        {
          "cx": "12",
          "cy": "12",
          "r": "2.5"
        }
      ],
      [
        "path",
        {
          "d": "M12 3.5v2.1M12 18.4v2.1M3.5 12h2.1M18.4 12h2.1M6 6l1.5 1.5M16.5 16.5 18 18M6 18l1.5-1.5M16.5 7.5 18 6"
        }
      ]
    ]
  ],
  "printer": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M7 8V4.5h10V8"
        }
      ],
      [
        "rect",
        {
          "x": "3.5",
          "y": "8",
          "width": "17",
          "height": "8.5",
          "rx": "2.5"
        }
      ],
      [
        "path",
        {
          "d": "M7 13.5h10v6H7z"
        }
      ],
      [
        "path",
        {
          "d": "M17 11h.01"
        }
      ]
    ]
  ],
  "share": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "circle",
        {
          "cx": "6",
          "cy": "12",
          "r": "2.5"
        }
      ],
      [
        "circle",
        {
          "cx": "17.5",
          "cy": "6",
          "r": "2.5"
        }
      ],
      [
        "circle",
        {
          "cx": "17.5",
          "cy": "18",
          "r": "2.5"
        }
      ],
      [
        "path",
        {
          "d": "M8.2 10.8l7.1-3.6M8.2 13.2l7.1 3.6"
        }
      ]
    ]
  ],
  "download": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"
        }
      ]
    ]
  ],
  "upload": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M12 15.5v-11M7.5 9 12 4.5 16.5 9M5 19.5h14"
        }
      ]
    ]
  ],
  "edit": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M4.5 19.5l1-4.2L16.2 4.6a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.7 18.5l-4.2 1Z"
        }
      ],
      [
        "path",
        {
          "d": "M14.5 6.5l3 3"
        }
      ]
    ]
  ],
  "trash": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M4 7h16M9.5 7V4.8h5V7M6.5 7l.9 12.2a1.8 1.8 0 0 0 1.8 1.6h5.6a1.8 1.8 0 0 0 1.8-1.6L17.5 7M10 11v5.5M14 11v5.5"
        }
      ]
    ]
  ],
  "more": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "circle",
        {
          "cx": "5.5",
          "cy": "12",
          "r": "1.5",
          "fill": "currentColor",
          "stroke": "none"
        }
      ],
      [
        "circle",
        {
          "cx": "12",
          "cy": "12",
          "r": "1.5",
          "fill": "currentColor",
          "stroke": "none"
        }
      ],
      [
        "circle",
        {
          "cx": "18.5",
          "cy": "12",
          "r": "1.5",
          "fill": "currentColor",
          "stroke": "none"
        }
      ]
    ]
  ],
  "info": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "circle",
        {
          "cx": "12",
          "cy": "12",
          "r": "8.5"
        }
      ],
      [
        "path",
        {
          "d": "M12 11v5.5M12 7.8h.01"
        }
      ]
    ]
  ],
  "help": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "circle",
        {
          "cx": "12",
          "cy": "12",
          "r": "8.5"
        }
      ],
      [
        "path",
        {
          "d": "M9.3 9.3a2.8 2.8 0 0 1 5.4.8c0 1.9-2.7 2.3-2.7 4M12 17.2h.01"
        }
      ]
    ]
  ],
  "warning": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M10.3 5.2 3 17.8a2 2 0 0 0 1.7 3h14.6a2 2 0 0 0 1.7-3L13.7 5.2a2 2 0 0 0-3.4 0Z"
        }
      ],
      [
        "path",
        {
          "d": "M12 9.5V14M12 17h.01"
        }
      ]
    ]
  ],
  "wifi": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M3.5 9.8a12.5 12.5 0 0 1 17 0M6.5 13.2a8.2 8.2 0 0 1 11 0M9.4 16.5a4 4 0 0 1 5.2 0"
        }
      ],
      [
        "path",
        {
          "d": "M12 19.9h.01"
        }
      ]
    ]
  ],
  "battery": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "rect",
        {
          "x": "3",
          "y": "7.5",
          "width": "15.5",
          "height": "9",
          "rx": "2.5"
        }
      ],
      [
        "path",
        {
          "d": "M21 10.5v3"
        }
      ],
      [
        "rect",
        {
          "x": "6",
          "y": "10.2",
          "width": "7",
          "height": "3.6",
          "rx": "1",
          "fill": "currentColor",
          "stroke": "none"
        }
      ]
    ]
  ],
  "flashlight": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M12 1.6v1.7M6.4 3.4 7.8 4.7M17.6 3.4 16.2 4.7"
        }
      ],
      [
        "path",
        {
          "d": "M8.5 9.4 7.5 6A1.6 1.6 0 0 1 9 4.4h6A1.6 1.6 0 0 1 16.5 6l-1 3.4Z"
        }
      ],
      [
        "rect",
        {
          "x": "8.6",
          "y": "9.4",
          "width": "6.8",
          "height": "11",
          "rx": "2.4"
        }
      ],
      [
        "path",
        {
          "d": "M12 13.1v3"
        }
      ]
    ]
  ],
  "keyboard": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "rect",
        {
          "x": "2.5",
          "y": "5.5",
          "width": "19",
          "height": "13",
          "rx": "3"
        }
      ],
      [
        "path",
        {
          "d": "M6.2 10h.01M9.6 10h.01M13 10h.01M16.4 10h.01M19.8 10h.01M7 14.2h10"
        }
      ]
    ]
  ],
  "login": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M14 4.5h3.5a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H14"
        }
      ],
      [
        "path",
        {
          "d": "M4 12h10M10.5 8.5 14 12l-3.5 3.5"
        }
      ]
    ]
  ],
  "volume": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M3.5 9.5H7l5-4v13l-5-4H3.5a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1Z"
        }
      ],
      [
        "path",
        {
          "d": "M15.5 9a4.2 4.2 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"
        }
      ]
    ]
  ],
  "vibrate": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "rect",
        {
          "x": "8.5",
          "y": "5",
          "width": "7",
          "height": "14",
          "rx": "2"
        }
      ],
      [
        "path",
        {
          "d": "M5 8v8M2.5 10v4M19 8v8M21.5 10v4"
        }
      ]
    ]
  ],
  "globe": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "circle",
        {
          "cx": "12",
          "cy": "12",
          "r": "8.5"
        }
      ],
      [
        "ellipse",
        {
          "cx": "12",
          "cy": "12",
          "rx": "3.8",
          "ry": "8.5"
        }
      ],
      [
        "path",
        {
          "d": "M3.5 12h17"
        }
      ]
    ]
  ],
  "logout": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M10 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H10M14.5 8l4 4-4 4M18.5 12h-9"
        }
      ]
    ]
  ],
  "archive": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "rect",
        {
          "x": "3.5",
          "y": "4.5",
          "width": "17",
          "height": "4.5",
          "rx": "1.8"
        }
      ],
      [
        "path",
        {
          "d": "M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M10 13h4"
        }
      ]
    ]
  ],
  "ticket": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M4 7.5A2.5 2.5 0 0 1 6.5 5h11A2.5 2.5 0 0 1 20 7.5v1.8a2.8 2.8 0 0 0 0 5.4v1.8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5v-1.8a2.8 2.8 0 0 0 0-5.4V7.5Z"
        }
      ],
      [
        "path",
        {
          "d": "M14.5 8v1.5M14.5 11.2v1.6M14.5 14.5V16"
        }
      ]
    ]
  ],
  "receipt": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M6 3.5h12V20l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 20V3.5Z"
        }
      ],
      [
        "path",
        {
          "d": "M9 8h6M9 11.5h6M9 15h3.5"
        }
      ]
    ]
  ],
  "camera": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M4 8.5a2 2 0 0 1 2-2h2.2l1.3-2h5l1.3 2H18a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-9Z"
        }
      ],
      [
        "circle",
        {
          "cx": "12",
          "cy": "13",
          "r": "3.4"
        }
      ]
    ]
  ],
  "image": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "rect",
        {
          "x": "3.5",
          "y": "5",
          "width": "17",
          "height": "14",
          "rx": "3"
        }
      ],
      [
        "circle",
        {
          "cx": "8.5",
          "cy": "10",
          "r": "1.5"
        }
      ],
      [
        "path",
        {
          "d": "M20.5 15.2 15.9 11a1.5 1.5 0 0 0-2 0L6 19"
        }
      ]
    ]
  ],
  "eye": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"
        }
      ],
      [
        "circle",
        {
          "cx": "12",
          "cy": "12",
          "r": "3"
        }
      ]
    ]
  ],
  "eye_off": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M4 4l16 16"
        }
      ],
      [
        "path",
        {
          "d": "M9.9 5.9A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3.2 4"
        }
      ],
      [
        "path",
        {
          "d": "M6.4 7.3A16.6 16.6 0 0 0 2.5 12S6 18.5 12 18.5a9.4 9.4 0 0 0 3.9-.85"
        }
      ],
      [
        "path",
        {
          "d": "M9.9 9.9a3 3 0 0 0 4.2 4.2"
        }
      ]
    ]
  ],
  "refresh": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M20 12a8 8 0 0 1-13.7 5.6L4 15.5M4 12a8 8 0 0 1 13.7-5.6L20 8.5"
        }
      ],
      [
        "path",
        {
          "d": "M4 20v-4.5h4.5M20 4v4.5h-4.5"
        }
      ]
    ]
  ],
  "external": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M13 4.5h6.5V11M19.5 4.5 11 13M18.5 14.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7.5a2 2 0 0 1 2-2h3.5"
        }
      ]
    ]
  ],
  "sun": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "circle",
        {
          "cx": "12",
          "cy": "12",
          "r": "4"
        }
      ],
      [
        "path",
        {
          "d": "M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"
        }
      ]
    ]
  ],
  "moon": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M20 14.2A8.5 8.5 0 0 1 9.8 4a8.5 8.5 0 1 0 10.2 10.2Z"
        }
      ]
    ]
  ],
  "pause": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M8.5 5.5v13M15.5 5.5v13"
        }
      ]
    ]
  ],
  "play": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M8 5.4v13.2a1 1 0 0 0 1.5.9l11-6.6a1 1 0 0 0 0-1.8l-11-6.6a1 1 0 0 0-1.5.9Z"
        }
      ]
    ]
  ],
  "tune": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1"
        }
      ],
      [
        "circle",
        {
          "cx": "15",
          "cy": "7",
          "r": "2"
        }
      ],
      [
        "circle",
        {
          "cx": "9",
          "cy": "12",
          "r": "2"
        }
      ],
      [
        "circle",
        {
          "cx": "17",
          "cy": "17",
          "r": "2"
        }
      ]
    ]
  ],
  "tv": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "rect",
        {
          "x": "3",
          "y": "6",
          "width": "18",
          "height": "12",
          "rx": "2.5"
        }
      ],
      [
        "path",
        {
          "d": "M8 21h8M9 2.8l3 3.2 3-3.2"
        }
      ]
    ]
  ],
  "chart": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M4 4v16h16"
        }
      ],
      [
        "path",
        {
          "d": "M8 16v-4M12.5 16V8M17 16v-6.5"
        }
      ]
    ]
  ],
  "home": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M3.5 11.2 12 4l8.5 7.2"
        }
      ],
      [
        "path",
        {
          "d": "M5.5 9.8V19a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5V9.8"
        }
      ],
      [
        "path",
        {
          "d": "M9.8 20.5v-5.3h4.4v5.3"
        }
      ]
    ]
  ],
  "bag": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "1.8",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M5.5 8h13l1 11a1.8 1.8 0 0 1-1.8 2H6.3A1.8 1.8 0 0 1 4.5 19l1-11Z"
        }
      ],
      [
        "path",
        {
          "d": "M8.8 8V6.5a3.2 3.2 0 0 1 6.4 0V8"
        }
      ]
    ]
  ],
  "shield": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "2",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"
        }
      ]
    ]
  ],
  "star": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "2",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "m12 3 2.7 5.6 6.1.8-4.5 4.2 1.1 6-5.4-3-5.4 3 1.1-6L3.2 9.4l6.1-.8L12 3Z"
        }
      ]
    ]
  ],
  "sparkles": [
    "svg",
    {
      "viewBox": "0 0 24 24",
      "fill": "none",
      "stroke": "currentColor",
      "strokeWidth": "2",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "path",
        {
          "d": "m12 3 1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8L12 3Z"
        }
      ],
      [
        "path",
        {
          "d": "M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z"
        }
      ]
    ]
  ]
} as const;

export const QALART_HEROES_AST = {
  "hero_queue": [
    "svg",
    {
      "viewBox": "0 0 132 104",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.2",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "circle",
            {
              "cx": "64",
              "cy": "50",
              "r": "42",
              "fill": "#CFEAD9",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "20",
              "cy": "24",
              "r": "4",
              "fill": "#FDECA8",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "110",
              "cy": "20",
              "r": "3",
              "fill": "#D9744A",
              "stroke": "none"
            }
          ],
          [
            "path",
            {
              "d": "M22 58C19 54 25 51 22 45M31 58C28 54 34 51 31 45"
            }
          ],
          [
            "ellipse",
            {
              "cx": "26",
              "cy": "66",
              "rx": "12",
              "ry": "3.5",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M14 66H38L35 81C34.6 82.8 33.2 84 31.5 84H20.5C18.8 84 17.4 82.8 17 81Z",
              "fill": "#236B43"
            }
          ],
          [
            "path",
            {
              "d": "M16 73H36",
              "stroke": "#FAF7F0",
              "strokeWidth": "2"
            }
          ],
          [
            "path",
            {
              "d": "M51 48C48 44 54 41 51 35M60 48C57 44 63 41 60 35"
            }
          ],
          [
            "ellipse",
            {
              "cx": "60",
              "cy": "57",
              "rx": "14",
              "ry": "4",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M46 57H74L70.5 81C70.2 82.7 68.8 84 67 84H53C51.2 84 49.8 82.7 49.5 81Z",
              "fill": "#E5A23C"
            }
          ],
          [
            "rect",
            {
              "x": "49",
              "y": "66",
              "width": "22",
              "height": "9",
              "rx": "3",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M84 60C81 56 87 53 84 47M93 60C90 56 96 53 93 47"
            }
          ],
          [
            "ellipse",
            {
              "cx": "92",
              "cy": "68",
              "rx": "10",
              "ry": "3",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M82 68H102L99.5 81C99.2 82.7 98 84 96 84H88C86 84 84.8 82.7 84.5 81Z",
              "fill": "#639E7C"
            }
          ],
          [
            "g",
            {
              "transform": "rotate(8 114 66)"
            },
            [
              [
                "rect",
                {
                  "x": "104",
                  "y": "50",
                  "width": "20",
                  "height": "34",
                  "rx": "3",
                  "fill": "#FAF7F0"
                }
              ],
              [
                "rect",
                {
                  "x": "104",
                  "y": "50",
                  "width": "20",
                  "height": "8",
                  "rx": "3",
                  "fill": "#D9744A"
                }
              ],
              [
                "path",
                {
                  "d": "M108 65H120M108 71H117M108 77H119",
                  "strokeWidth": "1.8"
                }
              ]
            ]
          ],
          [
            "rect",
            {
              "x": "6",
              "y": "84",
              "width": "120",
              "height": "10",
              "rx": "5",
              "fill": "#B57B4C"
            }
          ],
          [
            "path",
            {
              "d": "M16 89H32M100 90H116",
              "stroke": "#FAF7F0",
              "strokeWidth": "1.6",
              "opacity": ".6"
            }
          ]
        ]
      ]
    ]
  ],
  "hero_pantry": [
    "svg",
    {
      "viewBox": "0 0 132 104",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.2",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "circle",
            {
              "cx": "66",
              "cy": "50",
              "r": "42",
              "fill": "#FDECA8",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "18",
              "cy": "28",
              "r": "4",
              "fill": "#FAF7F0",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "112",
              "cy": "24",
              "r": "4",
              "fill": "#D9744A",
              "stroke": "none"
            }
          ],
          [
            "path",
            {
              "d": "M13 82C11 67 23 57 36 57C49 57 61 67 59 82C54 84 49 79 47 73C42 79 30 79 25 73C23 79 18 84 13 82Z",
              "fill": "#E5A23C"
            }
          ],
          [
            "path",
            {
              "d": "M25 73C25 66 29 61 36 60M47 73C47 66 43 61 36 60"
            }
          ],
          [
            "ellipse",
            {
              "cx": "68",
              "cy": "83",
              "rx": "18",
              "ry": "4.5",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M68 63C65 58 71 55 68 48"
            }
          ],
          [
            "path",
            {
              "d": "M58 71H78L76 80C75.6 82.3 74 84 72 84H64C62 84 60.4 82.3 60 80Z",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M78 74H81C84.5 74 84.5 80 80.5 80H77"
            }
          ],
          [
            "ellipse",
            {
              "cx": "68",
              "cy": "71",
              "rx": "10",
              "ry": "3",
              "fill": "#B57B4C"
            }
          ],
          [
            "path",
            {
              "d": "M80 84C78 66 91 54 104 54C117 54 128 66 126 84Z",
              "fill": "#B57B4C"
            }
          ],
          [
            "path",
            {
              "d": "M95 62L103 71M106 59L114 68",
              "stroke": "#FAF7F0",
              "strokeWidth": "2.4"
            }
          ],
          [
            "rect",
            {
              "x": "6",
              "y": "84",
              "width": "120",
              "height": "10",
              "rx": "5",
              "fill": "#B57B4C"
            }
          ],
          [
            "path",
            {
              "d": "M16 89H32M100 90H116",
              "stroke": "#FAF7F0",
              "strokeWidth": "1.6",
              "opacity": ".6"
            }
          ]
        ]
      ]
    ]
  ],
  "hero_wallet": [
    "svg",
    {
      "viewBox": "0 0 132 104",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.2",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "circle",
            {
              "cx": "66",
              "cy": "50",
              "r": "42",
              "fill": "#FCE0D2",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "16",
              "cy": "28",
              "r": "4",
              "fill": "#FAF7F0",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "112",
              "cy": "24",
              "r": "4",
              "fill": "#E5A23C",
              "stroke": "none"
            }
          ],
          [
            "path",
            {
              "d": "M18 76v5a16 5 0 0 0 32 0v-5Z",
              "fill": "#E5A23C"
            }
          ],
          [
            "ellipse",
            {
              "cx": "34",
              "cy": "76",
              "rx": "16",
              "ry": "5",
              "fill": "#FDECA8"
            }
          ],
          [
            "path",
            {
              "d": "M19.5 67.5v5a14.5 5 0 0 0 29 0v-5Z",
              "fill": "#E5A23C"
            }
          ],
          [
            "ellipse",
            {
              "cx": "34",
              "cy": "67.5",
              "rx": "14.5",
              "ry": "5",
              "fill": "#FDECA8"
            }
          ],
          [
            "path",
            {
              "d": "M21 59v5a13 5 0 0 0 26 0v-5Z",
              "fill": "#E5A23C"
            }
          ],
          [
            "ellipse",
            {
              "cx": "34",
              "cy": "59",
              "rx": "13",
              "ry": "5",
              "fill": "#FDECA8"
            }
          ],
          [
            "text",
            {
              "x": "34",
              "y": "63.5",
              "fontFamily": "Trebuchet MS,sans-serif",
              "fontSize": "12",
              "fontWeight": "700",
              "textAnchor": "middle",
              "fill": "#B57B4C",
              "stroke": "none"
            },
            [
              "$"
            ]
          ],
          [
            "rect",
            {
              "x": "60",
              "y": "30",
              "width": "36",
              "height": "58",
              "rx": "6",
              "fill": "#236B43"
            }
          ],
          [
            "rect",
            {
              "x": "68",
              "y": "25",
              "width": "20",
              "height": "10",
              "rx": "4",
              "fill": "#CFEAD9"
            }
          ],
          [
            "path",
            {
              "d": "M68 44H88M68 52H82M68 60H86",
              "stroke": "#FAF7F0",
              "strokeWidth": "2"
            }
          ],
          [
            "path",
            {
              "d": "M69 72H87",
              "stroke": "#FDECA8",
              "strokeWidth": "3"
            }
          ],
          [
            "path",
            {
              "d": "M102 74H122L119 84H105Z",
              "fill": "#D9744A"
            }
          ],
          [
            "rect",
            {
              "x": "100",
              "y": "70",
              "width": "24",
              "height": "6",
              "rx": "3",
              "fill": "#D9744A"
            }
          ],
          [
            "path",
            {
              "d": "M112 72V58"
            }
          ],
          [
            "path",
            {
              "d": "M112 68C104 68 99 63 98 56C106 56 111 61 112 68Z",
              "fill": "#236B43"
            }
          ],
          [
            "path",
            {
              "d": "M112 68C120 68 125 63 126 56C118 56 113 61 112 68Z",
              "fill": "#639E7C"
            }
          ],
          [
            "path",
            {
              "d": "M112 58C109 52 110 45 112 41C114 45 115 52 112 58Z",
              "fill": "#E5A23C"
            }
          ],
          [
            "rect",
            {
              "x": "6",
              "y": "84",
              "width": "120",
              "height": "10",
              "rx": "5",
              "fill": "#B57B4C"
            }
          ],
          [
            "path",
            {
              "d": "M16 89H32M100 90H116",
              "stroke": "#FAF7F0",
              "strokeWidth": "1.6",
              "opacity": ".6"
            }
          ]
        ]
      ]
    ]
  ],
  "hero_guest": [
    "svg",
    {
      "viewBox": "0 0 132 104",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.2",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "circle",
            {
              "cx": "64",
              "cy": "50",
              "r": "42",
              "fill": "#EAE1F5",
              "stroke": "none"
            }
          ],
          [
            "g",
            {
              "transform": "rotate(-7 56 56)"
            },
            [
              [
                "path",
                {
                  "d": "M24 36H88A6 6 0 0 1 94 42V50A6 6 0 0 0 94 62V70A6 6 0 0 1 88 76H24A6 6 0 0 1 18 70V62A6 6 0 0 0 18 50V42A6 6 0 0 1 24 36Z",
                  "fill": "#FAF7F0"
                }
              ],
              [
                "path",
                {
                  "d": "M74 42V70",
                  "strokeDasharray": "3 5"
                }
              ],
              [
                "text",
                {
                  "x": "46",
                  "y": "61",
                  "fontFamily": "Trebuchet MS,sans-serif",
                  "fontSize": "13",
                  "fontWeight": "700",
                  "textAnchor": "middle",
                  "fill": "#1B241E",
                  "stroke": "none"
                },
                [
                  "#A-045"
                ]
              ],
              [
                "path",
                {
                  "d": "M80 50H88M80 58H86M80 66H88",
                  "strokeWidth": "1.8"
                }
              ]
            ]
          ],
          [
            "path",
            {
              "d": "M108 24C113 28 113 35 108 39M117 17C125 25 125 38 117 46",
              "stroke": "#E5A23C",
              "strokeWidth": "2.6"
            }
          ],
          [
            "ellipse",
            {
              "cx": "105",
              "cy": "83",
              "rx": "18",
              "ry": "4.5",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M118 71H121.5C125.5 71 125.5 78 121 78H116"
            }
          ],
          [
            "path",
            {
              "d": "M92 67H118L114.5 80C114.2 82.3 112.5 84 110 84H100C97.5 84 95.8 82.3 95.5 80Z",
              "fill": "#FAF7F0"
            }
          ],
          [
            "ellipse",
            {
              "cx": "105",
              "cy": "67",
              "rx": "13",
              "ry": "3.5",
              "fill": "#B57B4C"
            }
          ],
          [
            "path",
            {
              "d": "M94 75H116",
              "stroke": "#D9744A",
              "strokeWidth": "2.4"
            }
          ],
          [
            "path",
            {
              "d": "M99 60C96 56 102 53 99 48M108 60C105 56 111 53 108 48"
            }
          ],
          [
            "rect",
            {
              "x": "6",
              "y": "84",
              "width": "120",
              "height": "10",
              "rx": "5",
              "fill": "#B57B4C"
            }
          ],
          [
            "path",
            {
              "d": "M16 89H32M100 90H116",
              "stroke": "#FAF7F0",
              "strokeWidth": "1.6",
              "opacity": ".6"
            }
          ]
        ]
      ]
    ]
  ],
  "hero_store": [
    "svg",
    {
      "viewBox": "0 0 132 104",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.2",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "circle",
            {
              "cx": "62",
              "cy": "52",
              "r": "42",
              "fill": "#D9ECF8",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "20",
              "cy": "14",
              "r": "5",
              "fill": "#FDECA8",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "26",
              "y": "46",
              "width": "76",
              "height": "38",
              "rx": "5",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M46 84V63A12 12 0 0 1 70 63V84Z",
              "fill": "#236B43"
            }
          ],
          [
            "path",
            {
              "d": "M54 70V66A4 4 0 0 1 62 66V70Z",
              "fill": "#FDECA8"
            }
          ],
          [
            "circle",
            {
              "cx": "66",
              "cy": "75",
              "r": "2",
              "fill": "#FDECA8",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "76",
              "y": "57",
              "width": "16",
              "height": "16",
              "rx": "4",
              "fill": "#D9ECF8"
            }
          ],
          [
            "path",
            {
              "d": "M84 57V73M76 65H92",
              "strokeWidth": "2"
            }
          ],
          [
            "path",
            {
              "d": "M20 24H110V42a7.5 7.5 0 0 1-15 0a7.5 7.5 0 0 1-15 0a7.5 7.5 0 0 1-15 0a7.5 7.5 0 0 1-15 0a7.5 7.5 0 0 1-15 0a7.5 7.5 0 0 1-15 0Z",
              "fill": "#236B43"
            }
          ],
          [
            "path",
            {
              "d": "M35 24h15v18a7.5 7.5 0 0 1-15 0zM65 24h15v18a7.5 7.5 0 0 1-15 0zM95 24h15v18a7.5 7.5 0 0 1-15 0z",
              "fill": "#FAF7F0"
            }
          ],
          [
            "rect",
            {
              "x": "16",
              "y": "20",
              "width": "98",
              "height": "8",
              "rx": "4",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M114 74V56"
            }
          ],
          [
            "path",
            {
              "d": "M114 66C105 66 99 61 98 53C107 53 112 59 114 66Z",
              "fill": "#236B43"
            }
          ],
          [
            "path",
            {
              "d": "M114 66C122 66 127 61 128 54C119 54 115 59 114 66Z",
              "fill": "#639E7C"
            }
          ],
          [
            "path",
            {
              "d": "M114 58C111 52 112 44 114 40C116 44 117 52 114 58Z",
              "fill": "#E5A23C"
            }
          ],
          [
            "path",
            {
              "d": "M103 74H125L122.5 84H105.5Z",
              "fill": "#D9744A"
            }
          ],
          [
            "rect",
            {
              "x": "100",
              "y": "70",
              "width": "28",
              "height": "6",
              "rx": "3",
              "fill": "#D9744A"
            }
          ],
          [
            "rect",
            {
              "x": "6",
              "y": "84",
              "width": "122",
              "height": "10",
              "rx": "5",
              "fill": "#B57B4C"
            }
          ]
        ]
      ]
    ]
  ]
} as const;

export const QALART_SCENES_AST = {
  "welcome_garden": [
    "svg",
    {
      "viewBox": "0 0 220 140",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.2",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "circle",
            {
              "cx": "110",
              "cy": "70",
              "r": "58",
              "fill": "#CFEAD9",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "190",
              "cy": "36",
              "r": "9",
              "fill": "#FDECA8",
              "stroke": "none"
            }
          ],
          [
            "path",
            {
              "d": "M40 22H180V38a10 10 0 0 1-20 0a10 10 0 0 1-20 0a10 10 0 0 1-20 0a10 10 0 0 1-20 0a10 10 0 0 1-20 0a10 10 0 0 1-20 0a10 10 0 0 1-20 0Z",
              "fill": "#236B43"
            }
          ],
          [
            "path",
            {
              "d": "M60 22h20v16a10 10 0 0 1-20 0zM100 22h20v16a10 10 0 0 1-20 0zM140 22h20v16a10 10 0 0 1-20 0z",
              "fill": "#FAF7F0"
            }
          ],
          [
            "rect",
            {
              "x": "36",
              "y": "17",
              "width": "148",
              "height": "8",
              "rx": "4",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M46 100V66"
            }
          ],
          [
            "path",
            {
              "d": "M46 90C36 90 29 84 28 75C38 75 44 81 46 90Z",
              "fill": "#236B43"
            }
          ],
          [
            "path",
            {
              "d": "M46 86C56 86 63 80 64 71C54 71 48 77 46 86Z",
              "fill": "#639E7C"
            }
          ],
          [
            "path",
            {
              "d": "M46 76C42 68 43 59 46 54C49 59 50 68 46 76Z",
              "fill": "#236B43"
            }
          ],
          [
            "path",
            {
              "d": "M34 98H58L54 108H38Z",
              "fill": "#D9744A"
            }
          ],
          [
            "rect",
            {
              "x": "31",
              "y": "92",
              "width": "30",
              "height": "7",
              "rx": "3.5",
              "fill": "#D9744A"
            }
          ],
          [
            "path",
            {
              "d": "M78 87H73.5C68.5 87 68.5 96 74 96H80"
            }
          ],
          [
            "ellipse",
            {
              "cx": "92",
              "cy": "105",
              "rx": "22",
              "ry": "5",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M78 82H106L102.5 99.5C102 102.3 100 104 98 104H86C84 104 82 102.3 81.5 99.5Z",
              "fill": "#236B43"
            }
          ],
          [
            "ellipse",
            {
              "cx": "92",
              "cy": "82",
              "rx": "14",
              "ry": "4",
              "fill": "#FAF7F0"
            }
          ],
          [
            "rect",
            {
              "x": "81",
              "y": "88",
              "width": "22",
              "height": "9",
              "rx": "3",
              "fill": "#FDECA8"
            }
          ],
          [
            "path",
            {
              "d": "M88 73C85 68 91 65 88 59M98 73C95 68 101 65 98 59"
            }
          ],
          [
            "path",
            {
              "d": "M112 104C110 85 124 71 138 71C152 71 166 85 164 104C158 107 151 100 148 92C142 100 134 100 128 92C125 100 118 107 112 104Z",
              "fill": "#E5A23C"
            }
          ],
          [
            "path",
            {
              "d": "M128 92C128 84 132 77 138 76M148 92C148 84 144 77 138 76"
            }
          ],
          [
            "path",
            {
              "d": "M118 97C118 89 122 82 128 78",
              "stroke": "#FDECA8",
              "strokeWidth": "2.4"
            }
          ],
          [
            "path",
            {
              "d": "M201 88H204.5C209 88 209 97 204 97H196"
            }
          ],
          [
            "ellipse",
            {
              "cx": "188",
              "cy": "105",
              "rx": "19",
              "ry": "4.5",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M175 84H201L197.8 100.5C197.4 103 195.5 104.5 193 104.5H183C180.5 104.5 178.6 103 178.2 100.5Z",
              "fill": "#FCE0D2"
            }
          ],
          [
            "ellipse",
            {
              "cx": "188",
              "cy": "84",
              "rx": "13",
              "ry": "3.6",
              "fill": "#639E7C"
            }
          ],
          [
            "circle",
            {
              "cx": "188",
              "cy": "84",
              "r": "2.2",
              "fill": "#FAF7F0",
              "stroke": "none"
            }
          ],
          [
            "path",
            {
              "d": "M178 93H198",
              "stroke": "#D9744A",
              "strokeWidth": "2.4"
            }
          ],
          [
            "path",
            {
              "d": "M183 76C180 71 186 68 183 62M194 76C191 71 197 68 194 62"
            }
          ],
          [
            "rect",
            {
              "x": "14",
              "y": "108",
              "width": "192",
              "height": "14",
              "rx": "7",
              "fill": "#B57B4C"
            }
          ],
          [
            "path",
            {
              "d": "M30 115H54M166 115H190",
              "stroke": "#FAF7F0",
              "strokeWidth": "2",
              "opacity": ".6"
            }
          ],
          [
            "path",
            {
              "d": "M48 122V134M172 122V134"
            }
          ],
          [
            "path",
            {
              "d": "M26 134H194"
            }
          ],
          [
            "path",
            {
              "d": "M198 66V56M193 61H203",
              "stroke": "#E5A23C",
              "strokeWidth": "2.6"
            }
          ],
          [
            "circle",
            {
              "cx": "24",
              "cy": "66",
              "r": "4.5",
              "fill": "#FDECA8",
              "stroke": "none"
            }
          ]
        ]
      ]
    ]
  ],
  "tour_queue": [
    "svg",
    {
      "viewBox": "0 0 220 140",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.2",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "circle",
            {
              "cx": "110",
              "cy": "68",
              "r": "56",
              "fill": "#FDECA8",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "36",
              "cy": "42",
              "r": "5",
              "fill": "#FCE0D2",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "190",
              "cy": "98",
              "r": "5",
              "fill": "#CFEAD9",
              "stroke": "none"
            }
          ],
          [
            "path",
            {
              "d": "M24 118H196"
            }
          ],
          [
            "rect",
            {
              "x": "70",
              "y": "100",
              "width": "16",
              "height": "11",
              "fill": "#B57B4C"
            }
          ],
          [
            "rect",
            {
              "x": "46",
              "y": "110",
              "width": "64",
              "height": "8",
              "rx": "4",
              "fill": "#B57B4C"
            }
          ],
          [
            "rect",
            {
              "x": "36",
              "y": "44",
              "width": "84",
              "height": "60",
              "rx": "10",
              "fill": "#B57B4C"
            }
          ],
          [
            "rect",
            {
              "x": "44",
              "y": "52",
              "width": "68",
              "height": "44",
              "rx": "6",
              "fill": "#FAF7F0"
            }
          ],
          [
            "rect",
            {
              "x": "60",
              "y": "38",
              "width": "36",
              "height": "11",
              "rx": "4",
              "fill": "#E5A23C"
            }
          ],
          [
            "text",
            {
              "x": "78",
              "y": "80",
              "fontFamily": "Trebuchet MS,sans-serif",
              "fontSize": "16",
              "fontWeight": "700",
              "textAnchor": "middle",
              "fill": "#1B241E",
              "stroke": "none"
            },
            [
              "#A-042"
            ]
          ],
          [
            "path",
            {
              "d": "M61 88H95",
              "stroke": "#639E7C",
              "strokeWidth": "2.4"
            }
          ],
          [
            "rect",
            {
              "x": "128",
              "y": "109",
              "width": "66",
              "height": "9",
              "rx": "4.5",
              "fill": "#E5A23C"
            }
          ],
          [
            "path",
            {
              "d": "M136 109C136 88 146 78 161 78C176 78 186 88 186 109Z",
              "fill": "#E5A23C"
            }
          ],
          [
            "path",
            {
              "d": "M145 101C146 92 152 86 160 84",
              "stroke": "#FDECA8",
              "strokeWidth": "2.6"
            }
          ],
          [
            "path",
            {
              "d": "M161 78V72"
            }
          ],
          [
            "circle",
            {
              "cx": "161",
              "cy": "68",
              "r": "4.5",
              "fill": "#FDECA8"
            }
          ],
          [
            "path",
            {
              "d": "M147 70C140 63 140 51 147 44M137 76C127 65 127 48 137 37M175 70C182 63 182 51 175 44M185 76C195 65 195 48 185 37",
              "stroke": "#236B43",
              "strokeWidth": "2.8"
            }
          ],
          [
            "path",
            {
              "d": "M56 32V22M51 27H61",
              "stroke": "#D9744A",
              "strokeWidth": "2.6"
            }
          ]
        ]
      ]
    ]
  ],
  "tour_menu": [
    "svg",
    {
      "viewBox": "0 0 220 140",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.2",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "circle",
            {
              "cx": "110",
              "cy": "70",
              "r": "56",
              "fill": "#EAE1F5",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "36",
              "cy": "46",
              "r": "5",
              "fill": "#FDECA8",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "184",
              "cy": "40",
              "r": "4",
              "fill": "#CFEAD9",
              "stroke": "none"
            }
          ],
          [
            "path",
            {
              "d": "M26 124H194"
            }
          ],
          [
            "rect",
            {
              "x": "62",
              "y": "68",
              "width": "7",
              "height": "46",
              "rx": "3",
              "fill": "#B57B4C"
            }
          ],
          [
            "rect",
            {
              "x": "151",
              "y": "68",
              "width": "7",
              "height": "46",
              "rx": "3",
              "fill": "#B57B4C"
            }
          ],
          [
            "rect",
            {
              "x": "34",
              "y": "108",
              "width": "152",
              "height": "11",
              "rx": "5.5",
              "fill": "#B57B4C"
            }
          ],
          [
            "rect",
            {
              "x": "44",
              "y": "118",
              "width": "16",
              "height": "6",
              "rx": "3",
              "fill": "#B57B4C"
            }
          ],
          [
            "rect",
            {
              "x": "160",
              "y": "118",
              "width": "16",
              "height": "6",
              "rx": "3",
              "fill": "#B57B4C"
            }
          ],
          [
            "ellipse",
            {
              "cx": "110",
              "cy": "105",
              "rx": "40",
              "ry": "4.5",
              "fill": "#FAF7F0"
            }
          ],
          [
            "rect",
            {
              "x": "78",
              "y": "96",
              "width": "64",
              "height": "11",
              "rx": "5.5",
              "fill": "#FDECA8"
            }
          ],
          [
            "rect",
            {
              "x": "76",
              "y": "92",
              "width": "68",
              "height": "7",
              "rx": "3.5",
              "fill": "#639E7C"
            }
          ],
          [
            "path",
            {
              "d": "M80 87H140L135 93H85Z",
              "fill": "#E5A23C"
            }
          ],
          [
            "path",
            {
              "d": "M78 88C78 77 90 71 110 71C130 71 142 77 142 88Z",
              "fill": "#FDECA8"
            }
          ],
          [
            "circle",
            {
              "cx": "103",
              "cy": "80",
              "r": "1.8",
              "fill": "#B57B4C",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "118",
              "cy": "80",
              "r": "1.8",
              "fill": "#B57B4C",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "50",
              "cy": "101",
              "r": "7",
              "fill": "#FDECA8"
            }
          ],
          [
            "circle",
            {
              "cx": "170",
              "cy": "101",
              "r": "7",
              "fill": "#FCE0D2"
            }
          ],
          [
            "rect",
            {
              "x": "54",
              "y": "68",
              "width": "112",
              "height": "10",
              "rx": "5",
              "fill": "#B57B4C"
            }
          ],
          [
            "path",
            {
              "d": "M83 68L87 51H97L101 68Z",
              "fill": "#E5A23C"
            }
          ],
          [
            "path",
            {
              "d": "M85 51C80 46 84 38 90 39C91 32 99 31 102 37C108 38 109 46 103 51Z",
              "fill": "#FCE0D2"
            }
          ],
          [
            "circle",
            {
              "cx": "96",
              "cy": "31",
              "r": "4",
              "fill": "#D9744A"
            }
          ],
          [
            "path",
            {
              "d": "M88 56H96M89 62H95",
              "strokeWidth": "1.8"
            }
          ],
          [
            "path",
            {
              "d": "M146 38L153 20",
              "stroke": "#236B43",
              "strokeWidth": "4"
            }
          ],
          [
            "path",
            {
              "d": "M127 45H153L149.5 65C149.1 67 147.5 68 145.5 68H134.5C132.5 68 130.9 67 130.5 65Z",
              "fill": "#D9744A"
            }
          ],
          [
            "path",
            {
              "d": "M127 45C127 36 133 32 140 32C147 32 153 36 153 45Z",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M129 55H151",
              "stroke": "#FDECA8",
              "strokeWidth": "2.6"
            }
          ],
          [
            "path",
            {
              "d": "M196 76V66M191 71H201",
              "stroke": "#E5A23C",
              "strokeWidth": "2.6"
            }
          ]
        ]
      ]
    ]
  ],
  "tour_wallet": [
    "svg",
    {
      "viewBox": "0 0 220 140",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.2",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "circle",
            {
              "cx": "106",
              "cy": "68",
              "r": "56",
              "fill": "#FCE0D2",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "182",
              "cy": "36",
              "r": "5",
              "fill": "#FDECA8",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "30",
              "cy": "34",
              "r": "4",
              "fill": "#CFEAD9",
              "stroke": "none"
            }
          ],
          [
            "path",
            {
              "d": "M22 119H198"
            }
          ],
          [
            "path",
            {
              "d": "M74 40V30M69 35H79",
              "stroke": "#E5A23C",
              "strokeWidth": "2.6"
            }
          ],
          [
            "circle",
            {
              "cx": "140",
              "cy": "28",
              "r": "4.5",
              "fill": "#D9744A",
              "stroke": "none"
            }
          ],
          [
            "path",
            {
              "d": "M32 56C54 48 82 52 104 62C126 52 154 48 176 56V102C154 94 126 98 104 108C82 98 54 94 32 102Z",
              "fill": "#236B43"
            }
          ],
          [
            "path",
            {
              "d": "M42 54C60 48 84 52 104 61V101C84 92 60 88 42 94Z",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M166 54C148 48 124 52 104 61V101C124 92 148 88 166 94Z",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M37 64V98M171 64V98",
              "stroke": "#FDECA8",
              "strokeDasharray": "3 5",
              "strokeWidth": "2"
            }
          ],
          [
            "path",
            {
              "d": "M54 64C66 61 80 63 90 68M54 74C66 71 76 73 84 77M118 68C128 63 142 61 154 64M118 77C128 73 142 71 154 74M126 85C134 83 142 83 150 85"
            }
          ],
          [
            "path",
            {
              "d": "M33 102V72"
            }
          ],
          [
            "path",
            {
              "d": "M33 88C23 88 17 82 16 74C25 74 31 80 33 88Z",
              "fill": "#236B43"
            }
          ],
          [
            "path",
            {
              "d": "M33 88C42 88 47 82 48 74C40 74 35 80 33 88Z",
              "fill": "#639E7C"
            }
          ],
          [
            "path",
            {
              "d": "M33 78C30 70 31 62 33 58C35 62 36 70 33 78Z",
              "fill": "#236B43"
            }
          ],
          [
            "path",
            {
              "d": "M20 104H46L42.5 118H23.5Z",
              "fill": "#D9744A"
            }
          ],
          [
            "rect",
            {
              "x": "17",
              "y": "99",
              "width": "32",
              "height": "7",
              "rx": "3.5",
              "fill": "#D9744A"
            }
          ],
          [
            "path",
            {
              "d": "M172 108v6a16 5 0 0 0 32 0v-6Z",
              "fill": "#E5A23C"
            }
          ],
          [
            "ellipse",
            {
              "cx": "188",
              "cy": "108",
              "rx": "16",
              "ry": "5",
              "fill": "#FDECA8"
            }
          ],
          [
            "path",
            {
              "d": "M174 99v6a14 4.5 0 0 0 28 0v-6Z",
              "fill": "#E5A23C"
            }
          ],
          [
            "ellipse",
            {
              "cx": "188",
              "cy": "99",
              "rx": "14",
              "ry": "4.5",
              "fill": "#FDECA8"
            }
          ],
          [
            "path",
            {
              "d": "M176 90.5v6a12 4 0 0 0 24 0v-6Z",
              "fill": "#E5A23C"
            }
          ],
          [
            "ellipse",
            {
              "cx": "188",
              "cy": "90.5",
              "rx": "12",
              "ry": "4",
              "fill": "#FDECA8"
            }
          ],
          [
            "text",
            {
              "x": "188",
              "y": "94.5",
              "fontFamily": "Trebuchet MS,sans-serif",
              "fontSize": "11",
              "fontWeight": "700",
              "textAnchor": "middle",
              "fill": "#B57B4C",
              "stroke": "none"
            },
            [
              "$"
            ]
          ]
        ]
      ]
    ]
  ],
  "empty_queues": [
    "svg",
    {
      "viewBox": "0 0 220 140",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.2",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "circle",
            {
              "cx": "110",
              "cy": "68",
              "r": "56",
              "fill": "#CFEAD9",
              "stroke": "none"
            }
          ],
          [
            "path",
            {
              "d": "M32 118H188"
            }
          ],
          [
            "path",
            {
              "d": "M52 58V46M46 52H58",
              "stroke": "#E5A23C",
              "strokeWidth": "2.6"
            }
          ],
          [
            "circle",
            {
              "cx": "168",
              "cy": "56",
              "r": "5",
              "fill": "#FDECA8",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "158",
              "cy": "40",
              "r": "3",
              "fill": "#D9744A",
              "stroke": "none"
            }
          ],
          [
            "path",
            {
              "d": "M137 75H146C154 75 154 87 145 87H130"
            }
          ],
          [
            "ellipse",
            {
              "cx": "110",
              "cy": "94",
              "rx": "34",
              "ry": "6",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M80 70H140L134.5 86C133.5 89 130.5 91 127 91H93C89.5 91 86.5 89 85.5 86Z",
              "fill": "#D9744A"
            }
          ],
          [
            "ellipse",
            {
              "cx": "110",
              "cy": "70",
              "rx": "30",
              "ry": "7",
              "fill": "#FAF7F0"
            }
          ],
          [
            "ellipse",
            {
              "cx": "110",
              "cy": "71",
              "rx": "23",
              "ry": "4.5",
              "fill": "#E5A23C"
            }
          ],
          [
            "path",
            {
              "d": "M84 81H136",
              "stroke": "#FAF7F0",
              "strokeWidth": "2.6"
            }
          ],
          [
            "path",
            {
              "d": "M98 60C92 52 104 46 98 35M122 60C116 52 128 46 122 35",
              "strokeWidth": "2.4"
            }
          ],
          [
            "rect",
            {
              "x": "34",
              "y": "100",
              "width": "152",
              "height": "12",
              "rx": "6",
              "fill": "#B57B4C"
            }
          ],
          [
            "path",
            {
              "d": "M46 106H72M150 106H176",
              "stroke": "#FAF7F0",
              "strokeWidth": "2",
              "opacity": ".6"
            }
          ],
          [
            "rect",
            {
              "x": "46",
              "y": "111",
              "width": "9",
              "height": "7",
              "rx": "3",
              "fill": "#B57B4C"
            }
          ],
          [
            "rect",
            {
              "x": "165",
              "y": "111",
              "width": "9",
              "height": "7",
              "rx": "3",
              "fill": "#B57B4C"
            }
          ]
        ]
      ]
    ]
  ],
  "empty_tickets": [
    "svg",
    {
      "viewBox": "0 0 220 140",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.2",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "circle",
            {
              "cx": "110",
              "cy": "68",
              "r": "56",
              "fill": "#FDECA8",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "40",
              "cy": "46",
              "r": "5",
              "fill": "#FCE0D2",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "182",
              "cy": "44",
              "r": "4",
              "fill": "#CFEAD9",
              "stroke": "none"
            }
          ],
          [
            "path",
            {
              "d": "M34 118H186"
            }
          ],
          [
            "rect",
            {
              "x": "30",
              "y": "92",
              "width": "160",
              "height": "20",
              "rx": "10",
              "fill": "#B57B4C"
            }
          ],
          [
            "rect",
            {
              "x": "48",
              "y": "111",
              "width": "16",
              "height": "7",
              "rx": "3.5",
              "fill": "#B57B4C"
            }
          ],
          [
            "rect",
            {
              "x": "156",
              "y": "111",
              "width": "16",
              "height": "7",
              "rx": "3.5",
              "fill": "#B57B4C"
            }
          ],
          [
            "path",
            {
              "d": "M46 102H76M144 102H174",
              "stroke": "#FAF7F0",
              "strokeWidth": "2",
              "opacity": ".6"
            }
          ],
          [
            "g",
            {
              "transform": "rotate(-5 110 72)"
            },
            [
              [
                "path",
                {
                  "d": "M66 46H154A8 8 0 0 1 162 54V64A8 8 0 0 0 162 80V88A8 8 0 0 1 154 98H66A8 8 0 0 1 58 88V80A8 8 0 0 0 58 64V54A8 8 0 0 1 66 46Z",
                  "fill": "#FFFFFF"
                }
              ],
              [
                "path",
                {
                  "d": "M136 51V93",
                  "strokeDasharray": "3 6"
                }
              ],
              [
                "path",
                {
                  "d": "M76 64H118M76 76H106M76 88H114",
                  "stroke": "#639E7C",
                  "strokeWidth": "2.6",
                  "strokeDasharray": "5 6"
                }
              ],
              [
                "circle",
                {
                  "cx": "149",
                  "cy": "72",
                  "r": "8",
                  "fill": "#FDECA8"
                }
              ],
              [
                "circle",
                {
                  "cx": "149",
                  "cy": "72",
                  "r": "3",
                  "fill": "#D9744A",
                  "stroke": "none"
                }
              ]
            ]
          ],
          [
            "path",
            {
              "d": "M42 50V40M37 45H47",
              "stroke": "#D9744A",
              "strokeWidth": "2.6"
            }
          ],
          [
            "circle",
            {
              "cx": "182",
              "cy": "64",
              "r": "4",
              "fill": "#CFEAD9",
              "stroke": "none"
            }
          ]
        ]
      ]
    ]
  ],
  "empty_pantry": [
    "svg",
    {
      "viewBox": "0 0 220 140",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.2",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "circle",
            {
              "cx": "110",
              "cy": "68",
              "r": "56",
              "fill": "#D9ECF8",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "40",
              "cy": "42",
              "r": "5",
              "fill": "#FDECA8",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "180",
              "cy": "52",
              "r": "4",
              "fill": "#FCE0D2",
              "stroke": "none"
            }
          ],
          [
            "path",
            {
              "d": "M36 128H184"
            }
          ],
          [
            "rect",
            {
              "x": "80",
              "y": "118",
              "width": "60",
              "height": "10",
              "rx": "5",
              "fill": "#B57B4C"
            }
          ],
          [
            "path",
            {
              "d": "M100 96H120L126 118H94Z",
              "fill": "#B57B4C"
            }
          ],
          [
            "ellipse",
            {
              "cx": "110",
              "cy": "92",
              "rx": "58",
              "ry": "10",
              "fill": "#B57B4C"
            }
          ],
          [
            "path",
            {
              "d": "M78 96H96M126 96H144",
              "stroke": "#FAF7F0",
              "strokeWidth": "2",
              "opacity": ".6"
            }
          ],
          [
            "path",
            {
              "d": "M62 90C62 56 84 38 110 38C136 38 158 56 158 90A48 8 0 0 1 62 90Z",
              "fill": "#FFFFFF",
              "fillOpacity": ".5"
            }
          ],
          [
            "path",
            {
              "d": "M78 74C80 62 88 52 100 46",
              "stroke": "#FFFFFF",
              "strokeWidth": "4"
            }
          ],
          [
            "circle",
            {
              "cx": "142",
              "cy": "62",
              "r": "3",
              "fill": "#FFFFFF",
              "stroke": "none"
            }
          ],
          [
            "path",
            {
              "d": "M110 38V32"
            }
          ],
          [
            "circle",
            {
              "cx": "110",
              "cy": "27",
              "r": "6",
              "fill": "#E5A23C"
            }
          ],
          [
            "path",
            {
              "d": "M174 74V64M169 69H179",
              "stroke": "#E5A23C",
              "strokeWidth": "2.6"
            }
          ],
          [
            "circle",
            {
              "cx": "44",
              "cy": "84",
              "r": "4",
              "fill": "#CFEAD9",
              "stroke": "none"
            }
          ]
        ]
      ]
    ]
  ],
  "empty_archive": [
    "svg",
    {
      "viewBox": "0 0 220 140",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.2",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "circle",
            {
              "cx": "110",
              "cy": "68",
              "r": "56",
              "fill": "#EAE1F5",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "44",
              "cy": "44",
              "r": "5",
              "fill": "#CFEAD9",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "178",
              "cy": "42",
              "r": "4",
              "fill": "#FDECA8",
              "stroke": "none"
            }
          ],
          [
            "path",
            {
              "d": "M44 122H176"
            }
          ],
          [
            "rect",
            {
              "x": "54",
              "y": "64",
              "width": "112",
              "height": "58",
              "rx": "7",
              "fill": "#FCE0D2"
            }
          ],
          [
            "rect",
            {
              "x": "46",
              "y": "48",
              "width": "128",
              "height": "22",
              "rx": "7",
              "fill": "#FDECA8"
            }
          ],
          [
            "rect",
            {
              "x": "70",
              "y": "79",
              "width": "56",
              "height": "26",
              "rx": "5",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M78 88H118M78 96H104",
              "strokeWidth": "2"
            }
          ],
          [
            "path",
            {
              "d": "M138 44H152V106L145 99L138 106Z",
              "fill": "#236B43"
            }
          ],
          [
            "path",
            {
              "d": "M145 52V86",
              "stroke": "#639E7C",
              "strokeWidth": "2"
            }
          ],
          [
            "path",
            {
              "d": "M40 58C40 50 45 45 53 44C52 52 47 57 40 58Z",
              "fill": "#639E7C"
            }
          ],
          [
            "path",
            {
              "d": "M172 86V76M167 81H177",
              "stroke": "#D9744A",
              "strokeWidth": "2.6"
            }
          ]
        ]
      ]
    ]
  ],
  "empty_teams": [
    "svg",
    {
      "viewBox": "0 0 220 140",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.2",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "circle",
            {
              "cx": "110",
              "cy": "68",
              "r": "56",
              "fill": "#FCE0D2",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "36",
              "cy": "46",
              "r": "5",
              "fill": "#FDECA8",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "184",
              "cy": "50",
              "r": "4",
              "fill": "#CFEAD9",
              "stroke": "none"
            }
          ],
          [
            "path",
            {
              "d": "M24 122H196"
            }
          ],
          [
            "path",
            {
              "d": "M35 93h6l-8 29h-6zM64 93h6l7 29h-6z",
              "fill": "#B57B4C"
            }
          ],
          [
            "path",
            {
              "d": "M32 50C32 46 35 44 39 44H42C45 44 47 46 47 50V86H32Z",
              "fill": "#EAE1F5"
            }
          ],
          [
            "rect",
            {
              "x": "32",
              "y": "82",
              "width": "48",
              "height": "11",
              "rx": "5.5",
              "fill": "#EAE1F5"
            }
          ],
          [
            "path",
            {
              "d": "M150 93h6l-7 29h-6zM179 93h6l8 29h-6z",
              "fill": "#B57B4C"
            }
          ],
          [
            "path",
            {
              "d": "M173 50C173 46 176 44 180 44H183C186 44 188 46 188 50V86H173Z",
              "fill": "#D9ECF8"
            }
          ],
          [
            "rect",
            {
              "x": "140",
              "y": "82",
              "width": "48",
              "height": "11",
              "rx": "5.5",
              "fill": "#D9ECF8"
            }
          ],
          [
            "rect",
            {
              "x": "105",
              "y": "90",
              "width": "10",
              "height": "24",
              "fill": "#B57B4C"
            }
          ],
          [
            "rect",
            {
              "x": "88",
              "y": "114",
              "width": "44",
              "height": "8",
              "rx": "4",
              "fill": "#B57B4C"
            }
          ],
          [
            "ellipse",
            {
              "cx": "110",
              "cy": "82",
              "rx": "28",
              "ry": "7.5",
              "fill": "#B57B4C"
            }
          ],
          [
            "path",
            {
              "d": "M82 82v5a28 7.5 0 0 0 56 0v-5Z",
              "fill": "#B57B4C"
            }
          ],
          [
            "path",
            {
              "d": "M110 62V52M105 57H115",
              "stroke": "#236B43",
              "strokeWidth": "2.4"
            }
          ]
        ]
      ]
    ]
  ],
  "empty_alerts": [
    "svg",
    {
      "viewBox": "0 0 220 140",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.2",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "circle",
            {
              "cx": "110",
              "cy": "72",
              "r": "54",
              "fill": "#CFEAD9",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "44",
              "cy": "50",
              "r": "5",
              "fill": "#FDECA8",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "180",
              "cy": "58",
              "r": "4",
              "fill": "#FCE0D2",
              "stroke": "none"
            }
          ],
          [
            "path",
            {
              "d": "M40 124H180"
            }
          ],
          [
            "rect",
            {
              "x": "58",
              "y": "112",
              "width": "104",
              "height": "12",
              "rx": "6",
              "fill": "#E5A23C"
            }
          ],
          [
            "path",
            {
              "d": "M74 112C74 86 90 72 110 72C130 72 146 86 146 112Z",
              "fill": "#E5A23C"
            }
          ],
          [
            "path",
            {
              "d": "M86 102C88 91 96 83 108 80",
              "stroke": "#FDECA8",
              "strokeWidth": "3"
            }
          ],
          [
            "path",
            {
              "d": "M110 72V65"
            }
          ],
          [
            "circle",
            {
              "cx": "110",
              "cy": "61",
              "r": "6",
              "fill": "#FDECA8"
            }
          ],
          [
            "circle",
            {
              "cx": "110",
              "cy": "34",
              "r": "4",
              "fill": "#FDECA8",
              "stroke": "none"
            }
          ],
          [
            "path",
            {
              "d": "M88 62C80 52 80 38 88 28M132 62C140 52 140 38 132 28",
              "stroke": "#236B43",
              "strokeWidth": "3"
            }
          ],
          [
            "path",
            {
              "d": "M74 70C62 55 62 35 74 20M146 70C158 55 158 35 146 20",
              "stroke": "#236B43",
              "strokeWidth": "2.6"
            }
          ]
        ]
      ]
    ]
  ],
  "team_crew": [
    "svg",
    {
      "viewBox": "0 0 240 132",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.1",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "ellipse",
            {
              "cx": "120",
              "cy": "68",
              "rx": "76",
              "ry": "52",
              "fill": "#CFEAD9",
              "stroke": "none",
              "opacity": ".78"
            }
          ],
          [
            "circle",
            {
              "cx": "38",
              "cy": "40",
              "r": "5",
              "fill": "#FDECA8",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "204",
              "cy": "36",
              "r": "4.5",
              "fill": "#FCE0D2",
              "stroke": "none"
            }
          ],
          [
            "path",
            {
              "d": "M198 62v9M193.5 66.5h9",
              "stroke": "#E5A23C",
              "strokeWidth": "2.4"
            }
          ],
          [
            "path",
            {
              "d": "M44 74c-5-2-7-7-5-12c5 2 7 7 5 12Z",
              "fill": "#639E7C",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "74",
              "y": "14",
              "width": "92",
              "height": "50",
              "rx": "11",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M74 25a11 11 0 0 1 11-11h70a11 11 0 0 1 11 11v4H74Z",
              "fill": "#236B43"
            }
          ],
          [
            "circle",
            {
              "cx": "86",
              "cy": "21.5",
              "r": "2.2",
              "fill": "#FDECA8",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "94",
              "cy": "21.5",
              "r": "2.2",
              "fill": "#CFEAD9",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "102",
              "cy": "21.5",
              "r": "2.2",
              "fill": "#FCE0D2",
              "stroke": "none"
            }
          ],
          [
            "text",
            {
              "x": "120",
              "y": "48",
              "fontFamily": "Plus Jakarta Sans,Trebuchet MS,sans-serif",
              "fontSize": "16",
              "fontWeight": "800",
              "textAnchor": "middle",
              "fill": "#1B241E",
              "stroke": "none"
            },
            [
              "#T-007"
            ]
          ],
          [
            "path",
            {
              "d": "M98 56h44",
              "stroke": "#639E7C",
              "strokeWidth": "2.2"
            }
          ],
          [
            "path",
            {
              "d": "M120 64v10"
            }
          ],
          [
            "circle",
            {
              "cx": "72",
              "cy": "70",
              "r": "10.5",
              "fill": "#FCE0D2"
            }
          ],
          [
            "path",
            {
              "d": "M63 67c3-5 15-5 18 0",
              "fill": "#1B241E"
            }
          ],
          [
            "path",
            {
              "d": "M55 98c0-10 7.5-16 17-16s17 6 17 16Z",
              "fill": "#EAE1F5"
            }
          ],
          [
            "path",
            {
              "d": "M64 85h16v13H64Z",
              "fill": "#236B43"
            }
          ],
          [
            "circle",
            {
              "cx": "168",
              "cy": "70",
              "r": "10.5",
              "fill": "#FDECA8"
            }
          ],
          [
            "path",
            {
              "d": "M159 67c3-5 15-5 18 0",
              "fill": "#1B241E"
            }
          ],
          [
            "path",
            {
              "d": "M151 98c0-10 7.5-16 17-16s17 6 17 16Z",
              "fill": "#D9ECF8"
            }
          ],
          [
            "path",
            {
              "d": "M160 85h16v13h-16Z",
              "fill": "#639E7C"
            }
          ],
          [
            "circle",
            {
              "cx": "120",
              "cy": "65",
              "r": "12",
              "fill": "#FCE0D2"
            }
          ],
          [
            "path",
            {
              "d": "M109 62c4-6 18-6 22 0",
              "fill": "#1B241E"
            }
          ],
          [
            "path",
            {
              "d": "M100 98c0-12 9-19 20-19s20 7 20 19Z",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M109 82h22v16h-22Z",
              "fill": "#236B43"
            }
          ],
          [
            "rect",
            {
              "x": "114",
              "y": "87",
              "width": "12",
              "height": "5",
              "rx": "2.5",
              "fill": "#FDECA8",
              "strokeWidth": "1.6"
            }
          ],
          [
            "path",
            {
              "d": "M36 88h14l-2 10H38Z",
              "fill": "#D9744A"
            }
          ],
          [
            "rect",
            {
              "x": "34",
              "y": "84",
              "width": "18",
              "height": "4.5",
              "rx": "2",
              "fill": "#D9744A"
            }
          ],
          [
            "path",
            {
              "d": "M43 84v-9M43 80c-5 0-8-3-8-7c5 0 8 3 8 7ZM43 80c5 0 8-3 8-7c-5 0-8 3-8 7Z",
              "fill": "#236B43"
            }
          ],
          [
            "path",
            {
              "d": "M188 98c0-7 5-11 11-11s11 4 11 11Z",
              "fill": "#E5A23C"
            }
          ],
          [
            "path",
            {
              "d": "M199 87v-3"
            }
          ],
          [
            "circle",
            {
              "cx": "199",
              "cy": "82.5",
              "r": "2",
              "fill": "#FDECA8"
            }
          ],
          [
            "rect",
            {
              "x": "24",
              "y": "98",
              "width": "192",
              "height": "13",
              "rx": "6.5",
              "fill": "#B57B4C"
            }
          ],
          [
            "path",
            {
              "d": "M40 104.5h28M172 104.5h28",
              "stroke": "#FAF7F0",
              "strokeWidth": "2",
              "opacity": ".6"
            }
          ],
          [
            "path",
            {
              "d": "M42 111v9M198 111v9M30 120h180"
            }
          ]
        ]
      ]
    ]
  ],
  "team_queue_icon": [
    "svg",
    {
      "viewBox": "0 0 40 40",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "1.8",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "rect",
            {
              "x": "4",
              "y": "9",
              "width": "22",
              "height": "16",
              "rx": "4.5",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M10 15h10M10 19.5h6",
              "stroke": "#236B43",
              "strokeWidth": "2"
            }
          ],
          [
            "rect",
            {
              "x": "14",
              "y": "15",
              "width": "22",
              "height": "16",
              "rx": "4.5",
              "fill": "#FDECA8"
            }
          ],
          [
            "circle",
            {
              "cx": "21",
              "cy": "21",
              "r": "2.6",
              "fill": "#236B43",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "29",
              "cy": "21",
              "r": "2.6",
              "fill": "#D9744A",
              "stroke": "none"
            }
          ],
          [
            "path",
            {
              "d": "M17.5 27.5c.8-2.4 2.2-3.4 3.5-3.4s2.7 1 3.5 3.4M25.5 27.5c.8-2.4 2.2-3.4 3.5-3.4s2.7 1 3.5 3.4"
            }
          ]
        ]
      ]
    ]
  ]
} as const;

export const QALART_BIZ_AST = {
  "cafe": [
    "svg",
    {
      "viewBox": "0 0 44 44",
      "width": "32",
      "height": "32",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "ellipse",
            {
              "cx": "20",
              "cy": "34",
              "rx": "13",
              "ry": "3.2",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M10 18h20v7a10 9 0 0 1-20 0v-7Z",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M30 21h1.5c3.5 0 3.5 7.5 0 7.5H30"
            }
          ],
          [
            "ellipse",
            {
              "cx": "20",
              "cy": "18",
              "rx": "10",
              "ry": "2.8",
              "fill": "#B57B4C"
            }
          ],
          [
            "path",
            {
              "d": "M13 24h14",
              "stroke": "#D9744A",
              "strokeWidth": "2.4"
            }
          ],
          [
            "path",
            {
              "d": "M16 12c-2-2.2 2-3.8 0-6.5M23 12c-2-2.2 2-3.8 0-6.5",
              "stroke": "#639E7C",
              "strokeWidth": "1.8"
            }
          ],
          [
            "path",
            {
              "d": "M27 34.5c0-4 3.2-6.5 7-6.5s7 2.5 7 6.5c-2 1.2-3.8 0-4.4-1.5-1.4 1.6-3.8 1.6-5.2 0-.6 1.5-2.4 2.7-4.4 1.5Z",
              "fill": "#E5A23C"
            }
          ]
        ]
      ]
    ]
  ],
  "restaurant": [
    "svg",
    {
      "viewBox": "0 0 44 44",
      "width": "32",
      "height": "32",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "path",
            {
              "d": "M17 12c-2-2.2 2-4 0-6.5M23 10.5c-2-2.2 2-4 0-6.5M29 12c-2-2.2 2-4 0-6.5",
              "stroke": "#D9744A",
              "strokeWidth": "1.8"
            }
          ],
          [
            "circle",
            {
              "cx": "22",
              "cy": "15.5",
              "r": "2.6",
              "fill": "#E5A23C"
            }
          ],
          [
            "path",
            {
              "d": "M9 30a13 12.5 0 0 1 26 0Z",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M14 23a8.5 8 0 0 1 6-3.8",
              "stroke": "#639E7C",
              "strokeWidth": "2"
            }
          ],
          [
            "rect",
            {
              "x": "6",
              "y": "30",
              "width": "32",
              "height": "4.5",
              "rx": "2.2",
              "fill": "#236B43"
            }
          ],
          [
            "path",
            {
              "d": "M11 37h22",
              "stroke": "#B57B4C",
              "strokeWidth": "2"
            }
          ]
        ]
      ]
    ]
  ],
  "clinic": [
    "svg",
    {
      "viewBox": "0 0 44 44",
      "width": "32",
      "height": "32",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "rect",
            {
              "x": "7",
              "y": "12",
              "width": "30",
              "height": "24",
              "rx": "6",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M16 12V9.5A2.5 2.5 0 0 1 18.5 7h7A2.5 2.5 0 0 1 28 9.5V12",
              "fill": "#CFEAD9"
            }
          ],
          [
            "rect",
            {
              "x": "19.5",
              "y": "17.5",
              "width": "5",
              "height": "13",
              "rx": "1.6",
              "fill": "#236B43",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "15.5",
              "y": "21.5",
              "width": "13",
              "height": "5",
              "rx": "1.6",
              "fill": "#236B43",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "34.5",
              "cy": "33.5",
              "r": "5.5",
              "fill": "#FDECA8"
            }
          ],
          [
            "path",
            {
              "d": "M32.5 33.5h4M34.5 31.5v4",
              "stroke": "#236B43",
              "strokeWidth": "1.9"
            }
          ]
        ]
      ]
    ]
  ],
  "salon": [
    "svg",
    {
      "viewBox": "0 0 44 44",
      "width": "32",
      "height": "32",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "rect",
            {
              "x": "27",
              "y": "9",
              "width": "8.5",
              "height": "26",
              "rx": "3.2",
              "fill": "#FDECA8"
            }
          ],
          [
            "path",
            {
              "d": "M27 14h4M27 18h4M27 22h4M27 26h4M27 30h4",
              "strokeWidth": "1.8"
            }
          ],
          [
            "path",
            {
              "d": "M10 10l14 15M24 10L10 25",
              "stroke": "#236B43",
              "strokeWidth": "2.4"
            }
          ],
          [
            "circle",
            {
              "cx": "11.5",
              "cy": "31",
              "r": "4.8",
              "fill": "#FCE0D2"
            }
          ],
          [
            "circle",
            {
              "cx": "22.5",
              "cy": "31",
              "r": "4.8",
              "fill": "#FCE0D2"
            }
          ],
          [
            "circle",
            {
              "cx": "17",
              "cy": "17.5",
              "r": "1.6",
              "fill": "#FAF7F0"
            }
          ]
        ]
      ]
    ]
  ],
  "office": [
    "svg",
    {
      "viewBox": "0 0 44 44",
      "width": "32",
      "height": "32",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "path",
            {
              "d": "M7 16L22 8l15 8Z",
              "fill": "#236B43"
            }
          ],
          [
            "rect",
            {
              "x": "8",
              "y": "16",
              "width": "28",
              "height": "3.5",
              "rx": "1.5",
              "fill": "#FAF7F0"
            }
          ],
          [
            "rect",
            {
              "x": "11",
              "y": "19.5",
              "width": "4",
              "height": "12",
              "fill": "#FAF7F0"
            }
          ],
          [
            "rect",
            {
              "x": "20",
              "y": "19.5",
              "width": "4",
              "height": "12",
              "fill": "#FAF7F0"
            }
          ],
          [
            "rect",
            {
              "x": "29",
              "y": "19.5",
              "width": "4",
              "height": "12",
              "fill": "#FAF7F0"
            }
          ],
          [
            "rect",
            {
              "x": "7",
              "y": "31.5",
              "width": "30",
              "height": "4.5",
              "rx": "2",
              "fill": "#E5A23C"
            }
          ],
          [
            "circle",
            {
              "cx": "22",
              "cy": "12.5",
              "r": "1.6",
              "fill": "#FDECA8",
              "stroke": "none"
            }
          ]
        ]
      ]
    ]
  ],
  "retail": [
    "svg",
    {
      "viewBox": "0 0 44 44",
      "width": "32",
      "height": "32",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "path",
            {
              "d": "M15 16v-3a7 7 0 0 1 14 0v3",
              "stroke": "#236B43",
              "strokeWidth": "2.2"
            }
          ],
          [
            "path",
            {
              "d": "M10 16h24l2 18a3.5 3.5 0 0 1-3.5 3.8H11.5A3.5 3.5 0 0 1 8 34l2-18Z",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M10 16h24l.8 6.5H9.2Z",
              "fill": "#236B43"
            }
          ],
          [
            "circle",
            {
              "cx": "22",
              "cy": "29.5",
              "r": "4.6",
              "fill": "#FDECA8"
            }
          ],
          [
            "path",
            {
              "d": "M20 29.5l1.4 1.4 2.8-2.8",
              "stroke": "#236B43",
              "strokeWidth": "1.8"
            }
          ]
        ]
      ]
    ]
  ]
} as const;

export const QALART_FOOD_AST = {
  "coffee_cup": [
    "svg",
    {
      "data-natural": "",
      "viewBox": "0 0 56 56",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.6",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "ellipse",
            {
              "cx": "28",
              "cy": "47",
              "rx": "19",
              "ry": "4.2",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M13 23h30v10a15 12 0 0 1-30 0V23Z",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M43 27h1.5c5 0 5 11 0 11H43"
            }
          ],
          [
            "ellipse",
            {
              "cx": "28",
              "cy": "23",
              "rx": "15",
              "ry": "4",
              "fill": "#B57B4C"
            }
          ],
          [
            "path",
            {
              "d": "M17 31h22",
              "stroke": "#D9744A",
              "strokeWidth": "3.4"
            }
          ],
          [
            "path",
            {
              "d": "M22 15c-3-3 3-5 0-9M32 15c-3-3 3-5 0-9",
              "stroke": "#639E7C",
              "strokeWidth": "2.2"
            }
          ]
        ]
      ]
    ]
  ],
  "matcha_cup": [
    "svg",
    {
      "data-natural": "",
      "viewBox": "0 0 56 56",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.6",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "ellipse",
            {
              "cx": "28",
              "cy": "47",
              "rx": "19",
              "ry": "4.2",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M14 22h28l-3 19a5 5 0 0 1-5 4.3H22a5 5 0 0 1-5-4.3L14 22Z",
              "fill": "#FAF7F0"
            }
          ],
          [
            "ellipse",
            {
              "cx": "28",
              "cy": "22",
              "rx": "14",
              "ry": "4",
              "fill": "#639E7C"
            }
          ],
          [
            "path",
            {
              "d": "M28 20c-4-2-3-7 3-9c2 4 1 8-3 9Z",
              "fill": "#236B43",
              "stroke": "none"
            }
          ],
          [
            "path",
            {
              "d": "M18 32h20",
              "stroke": "#236B43",
              "strokeWidth": "3.4"
            }
          ],
          [
            "path",
            {
              "d": "M21 14c-3-3 3-5 0-9M37 14c-3-3 3-5 0-9",
              "stroke": "#B57B4C",
              "strokeWidth": "2.2"
            }
          ]
        ]
      ]
    ]
  ],
  "tea_pot": [
    "svg",
    {
      "data-natural": "",
      "viewBox": "0 0 56 56",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.6",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "path",
            {
              "d": "M15 28C9 27 6 23 4 17c6 0 10 3 12 8Z",
              "fill": "#D9744A"
            }
          ],
          [
            "path",
            {
              "d": "M42 27.6c8 0 8 10.8 0 10.8"
            }
          ],
          [
            "circle",
            {
              "cx": "28",
              "cy": "33",
              "r": "15",
              "fill": "#D9744A"
            }
          ],
          [
            "path",
            {
              "d": "M15 38c7 4 19 4 26 0",
              "stroke": "#FDECA8",
              "strokeWidth": "3.2"
            }
          ],
          [
            "path",
            {
              "d": "M28 31c3-3 6-3 8-2c-1 4-4 5-8 2Z",
              "fill": "#FAF7F0",
              "stroke": "none"
            }
          ],
          [
            "ellipse",
            {
              "cx": "28",
              "cy": "18",
              "rx": "10",
              "ry": "3.6",
              "fill": "#FAF7F0"
            }
          ],
          [
            "circle",
            {
              "cx": "28",
              "cy": "12.5",
              "r": "3.2",
              "fill": "#E5A23C"
            }
          ]
        ]
      ]
    ]
  ],
  "croissant": [
    "svg",
    {
      "data-natural": "",
      "viewBox": "0 0 56 56",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.6",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "path",
            {
              "d": "M7 36C7 24 16 14 28 14C40 14 49 24 49 36C46 39 42 36 41 31C38 37 32 39 28 39C24 39 18 37 15 31C14 36 10 39 7 36Z",
              "fill": "#E5A23C"
            }
          ],
          [
            "path",
            {
              "d": "M17.5 17.5 15 31M28 14V39M38.5 17.5 41 31",
              "stroke": "#B57B4C",
              "strokeWidth": "2.4"
            }
          ]
        ]
      ]
    ]
  ],
  "baguette": [
    "svg",
    {
      "data-natural": "",
      "viewBox": "0 0 56 56",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.6",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "g",
            {
              "transform": "rotate(-38 28 28)"
            },
            [
              [
                "rect",
                {
                  "x": "8",
                  "y": "17",
                  "width": "40",
                  "height": "22",
                  "rx": "11",
                  "fill": "#E5A23C"
                }
              ],
              [
                "path",
                {
                  "d": "M16 25l7 5M25 21l7 5M34 21l7 5M42 24l4 3",
                  "stroke": "#FDECA8",
                  "strokeWidth": "3.2"
                }
              ]
            ]
          ]
        ]
      ]
    ]
  ],
  "bread_loaf": [
    "svg",
    {
      "data-natural": "",
      "viewBox": "0 0 56 56",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.6",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "path",
            {
              "d": "M8 41V25C8 15 17 9 28 9C39 9 48 15 48 25V41a4 4 0 0 1-4 4H12a4 4 0 0 1-4-4Z",
              "fill": "#E5A23C"
            }
          ],
          [
            "path",
            {
              "d": "M17 21l8-6M26 23l9-7M35 25l6-4",
              "stroke": "#FDECA8",
              "strokeWidth": "3.2"
            }
          ],
          [
            "path",
            {
              "d": "M13 39h30",
              "stroke": "#B57B4C",
              "strokeWidth": "2.6"
            }
          ]
        ]
      ]
    ]
  ],
  "layer_cake": [
    "svg",
    {
      "data-natural": "",
      "viewBox": "0 0 56 56",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.6",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "path",
            {
              "d": "M8 28L28 18L48 26L26 36Z",
              "fill": "#FDECA8"
            }
          ],
          [
            "path",
            {
              "d": "M8 28v10l18 8V36Z",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M26 36v10l22-10V26Z",
              "fill": "#E5A23C"
            }
          ],
          [
            "path",
            {
              "d": "M26 41l22-10",
              "stroke": "#D9744A",
              "strokeWidth": "3"
            }
          ],
          [
            "circle",
            {
              "cx": "29",
              "cy": "15",
              "r": "4.5",
              "fill": "#D9744A"
            }
          ],
          [
            "path",
            {
              "d": "M29 11c1-3 4-4 6-3",
              "stroke": "#236B43",
              "strokeWidth": "2.2"
            }
          ]
        ]
      ]
    ]
  ],
  "cupcake": [
    "svg",
    {
      "data-natural": "",
      "viewBox": "0 0 56 56",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.6",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "path",
            {
              "d": "M15 34h26l-3 13a4 4 0 0 1-4 3H22a4 4 0 0 1-4-3L15 34Z",
              "fill": "#D9744A"
            }
          ],
          [
            "path",
            {
              "d": "M22 35l-2 13M28 35v14M34 35l2 13",
              "stroke": "#FDECA8",
              "strokeWidth": "2.2"
            }
          ],
          [
            "path",
            {
              "d": "M12 34C8 27 13 21 19 20C20 13 36 13 37 20C43 21 48 27 44 34Z",
              "fill": "#CFEAD9"
            }
          ],
          [
            "path",
            {
              "d": "M19 28c2-4 5-6 9-6",
              "stroke": "#FAF7F0",
              "strokeWidth": "3"
            }
          ],
          [
            "circle",
            {
              "cx": "28",
              "cy": "12",
              "r": "4.5",
              "fill": "#D9744A"
            }
          ]
        ]
      ]
    ]
  ],
  "cookie": [
    "svg",
    {
      "data-natural": "",
      "viewBox": "0 0 56 56",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.6",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "circle",
            {
              "cx": "28",
              "cy": "28",
              "r": "20",
              "fill": "#E5A23C"
            }
          ],
          [
            "circle",
            {
              "cx": "28",
              "cy": "28",
              "r": "14",
              "stroke": "#B57B4C",
              "strokeWidth": "2.4",
              "strokeDasharray": "3 7"
            }
          ],
          [
            "circle",
            {
              "cx": "20",
              "cy": "21",
              "r": "3.4",
              "fill": "#B57B4C",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "34",
              "cy": "18",
              "r": "3",
              "fill": "#B57B4C",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "37",
              "cy": "31",
              "r": "3.4",
              "fill": "#B57B4C",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "24",
              "cy": "35",
              "r": "3.2",
              "fill": "#B57B4C",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "31",
              "cy": "42",
              "r": "2.2",
              "fill": "#B57B4C",
              "stroke": "none"
            }
          ]
        ]
      ]
    ]
  ],
  "sandwich": [
    "svg",
    {
      "data-natural": "",
      "viewBox": "0 0 56 56",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.6",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "path",
            {
              "d": "M10 26v-4c0-7 7-12 18-12s18 5 18 12v4Z",
              "fill": "#E5A23C"
            }
          ],
          [
            "path",
            {
              "d": "M20 17h.01M28 14h.01M36 17h.01",
              "stroke": "#FDECA8",
              "strokeWidth": "3.4"
            }
          ],
          [
            "path",
            {
              "d": "M7 26c5-4 9 3 14 0s10-4 15 0 9 3 13 0v5H7Z",
              "fill": "#639E7C"
            }
          ],
          [
            "rect",
            {
              "x": "11",
              "y": "29",
              "width": "34",
              "height": "5",
              "rx": "2.5",
              "fill": "#D9744A"
            }
          ],
          [
            "rect",
            {
              "x": "9",
              "y": "37",
              "width": "38",
              "height": "11",
              "rx": "5.5",
              "fill": "#E5A23C"
            }
          ],
          [
            "path",
            {
              "d": "M10 32H46V36L42 40 38 36 34 40 30 36 26 40 22 36 18 40 14 36 10 40Z",
              "fill": "#FDECA8"
            }
          ]
        ]
      ]
    ]
  ],
  "burger": [
    "svg",
    {
      "data-natural": "",
      "viewBox": "0 0 56 56",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.6",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "path",
            {
              "d": "M8 26c0-11 8-18 20-18s20 7 20 18Z",
              "fill": "#E5A23C"
            }
          ],
          [
            "path",
            {
              "d": "M20 15h.01M28 12h.01M36 15h.01",
              "stroke": "#FAF7F0",
              "strokeWidth": "3.4"
            }
          ],
          [
            "path",
            {
              "d": "M7 26c5-4 9 3 15 0s10-4 15 0 8 3 13 0v5H7Z",
              "fill": "#639E7C"
            }
          ],
          [
            "rect",
            {
              "x": "9",
              "y": "33",
              "width": "38",
              "height": "9",
              "rx": "4.5",
              "fill": "#B57B4C"
            }
          ],
          [
            "path",
            {
              "d": "M9 31H47L43 38 38 34 33 39 28 34 23 39 18 34 13 38Z",
              "fill": "#FDECA8"
            }
          ],
          [
            "path",
            {
              "d": "M8 42h40v2a5 5 0 0 1-5 5H13a5 5 0 0 1-5-5v-2Z",
              "fill": "#E5A23C"
            }
          ]
        ]
      ]
    ]
  ],
  "pizza_slice": [
    "svg",
    {
      "data-natural": "",
      "viewBox": "0 0 56 56",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.6",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "path",
            {
              "d": "M15 22L28 49L41 22Z",
              "fill": "#FDECA8"
            }
          ],
          [
            "path",
            {
              "d": "M8 22C8 14 17 9 28 9C39 9 48 14 48 22C48 26 44 27 41 24C37 21 19 21 15 24C12 27 8 26 8 22Z",
              "fill": "#E5A23C"
            }
          ],
          [
            "circle",
            {
              "cx": "28",
              "cy": "30",
              "r": "3.4",
              "fill": "#D9744A",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "24.5",
              "cy": "37",
              "r": "2.2",
              "fill": "#D9744A",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "31.5",
              "cy": "37",
              "r": "2.2",
              "fill": "#D9744A",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "28",
              "cy": "43",
              "r": "1.8",
              "fill": "#D9744A",
              "stroke": "none"
            }
          ]
        ]
      ]
    ]
  ],
  "granola_bowl": [
    "svg",
    {
      "data-natural": "",
      "viewBox": "0 0 56 56",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.6",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "rect",
            {
              "x": "19",
              "y": "45",
              "width": "18",
              "height": "4.5",
              "rx": "2.2",
              "fill": "#639E7C"
            }
          ],
          [
            "path",
            {
              "d": "M8 29H48C48 39 40 46 28 46C16 46 8 39 8 29Z",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M12 29C13 21 21 17 28 17C35 17 43 21 44 29Z",
              "fill": "#E5A23C"
            }
          ],
          [
            "path",
            {
              "d": "M28 17c1-4 5-6 8-5c-1 4-4 6-8 5Z",
              "fill": "#639E7C",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "20",
              "cy": "24",
              "r": "3.4",
              "fill": "#D9744A",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "36",
              "cy": "24",
              "r": "3.4",
              "fill": "#D9744A",
              "stroke": "none"
            }
          ],
          [
            "path",
            {
              "d": "M11 34c7 5 27 5 34 0",
              "stroke": "#639E7C",
              "strokeWidth": "2.6"
            }
          ]
        ]
      ]
    ]
  ],
  "ice_cream": [
    "svg",
    {
      "data-natural": "",
      "viewBox": "0 0 56 56",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.6",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "path",
            {
              "d": "M15 30H41L30 52a2.4 2.4 0 0 1-4 0Z",
              "fill": "#E5A23C"
            }
          ],
          [
            "path",
            {
              "d": "M20 35l11 9M31 35l-7 10M24 46l5-5",
              "stroke": "#B57B4C",
              "strokeWidth": "2.2"
            }
          ],
          [
            "ellipse",
            {
              "cx": "28",
              "cy": "26",
              "rx": "14",
              "ry": "9.5",
              "fill": "#FDECA8"
            }
          ],
          [
            "circle",
            {
              "cx": "28",
              "cy": "16",
              "r": "8.5",
              "fill": "#CFEAD9"
            }
          ],
          [
            "circle",
            {
              "cx": "28",
              "cy": "5.5",
              "r": "3.2",
              "fill": "#D9744A"
            }
          ]
        ]
      ]
    ]
  ],
  "juice_glass": [
    "svg",
    {
      "data-natural": "",
      "viewBox": "0 0 56 56",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.6",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "path",
            {
              "d": "M32 36 42 5",
              "strokeWidth": "6"
            }
          ],
          [
            "path",
            {
              "d": "M32 36 42 5",
              "stroke": "#236B43",
              "strokeWidth": "2.8"
            }
          ],
          [
            "path",
            {
              "d": "M15 14H41L37 48a4 4 0 0 1-4 3.2H23A4 4 0 0 1 19 48L15 14Z",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M18.6 24H37.4L35.3 45.8a2.6 2.6 0 0 1-2.6 2.2H23.3a2.6 2.6 0 0 1-2.6-2.2L18.6 24Z",
              "fill": "#E5A23C"
            }
          ],
          [
            "circle",
            {
              "cx": "14",
              "cy": "14",
              "r": "6.4",
              "fill": "#E5A23C"
            }
          ],
          [
            "circle",
            {
              "cx": "14",
              "cy": "14",
              "r": "3.4",
              "fill": "#FDECA8"
            }
          ]
        ]
      ]
    ]
  ],
  "grocery_bag": [
    "svg",
    {
      "data-natural": "",
      "viewBox": "0 0 56 56",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.6",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "g",
            {
              "transform": "rotate(-16 23 19)"
            },
            [
              [
                "rect",
                {
                  "x": "16",
                  "y": "5",
                  "width": "13",
                  "height": "32",
                  "rx": "6.5",
                  "fill": "#E5A23C"
                }
              ],
              [
                "path",
                {
                  "d": "M20 15l5 4M20 25l5 4",
                  "stroke": "#FDECA8",
                  "strokeWidth": "2.4"
                }
              ]
            ]
          ],
          [
            "path",
            {
              "d": "M31 27C28 17 32 8 42 6C44 15 40 24 31 27Z",
              "fill": "#639E7C"
            }
          ],
          [
            "path",
            {
              "d": "M11 22H45L47 47a4 4 0 0 1-4 4.4H13A4 4 0 0 1 9 47L11 22Z",
              "fill": "#B57B4C"
            }
          ],
          [
            "path",
            {
              "d": "M11 22h34l1.6 8H9.4Z",
              "fill": "#E5A23C"
            }
          ],
          [
            "circle",
            {
              "cx": "28",
              "cy": "39",
              "r": "6.5",
              "fill": "#FAF7F0"
            }
          ],
          [
            "path",
            {
              "d": "M24.5 41c1-4 4-6 7-6c0 4-3 6-7 6Z",
              "fill": "#236B43",
              "stroke": "none"
            }
          ]
        ]
      ]
    ]
  ]
} as const;

export const QALART_QR_AST = {
  "qr_badge": [
    "svg",
    {
      "viewBox": "0 0 120 120",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "2.8",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "rect",
            {
              "x": "17",
              "y": "15",
              "width": "96",
              "height": "96",
              "rx": "26",
              "transform": "rotate(8 65 63)",
              "fill": "#FDECA8",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "8",
              "y": "8",
              "width": "104",
              "height": "104",
              "rx": "26",
              "fill": "#FFFFFF"
            }
          ],
          [
            "rect",
            {
              "x": "22",
              "y": "22",
              "width": "26",
              "height": "26",
              "rx": "7",
              "fill": "#236B43",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "27.5",
              "y": "27.5",
              "width": "15",
              "height": "15",
              "rx": "4",
              "fill": "#FFFFFF",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "30",
              "y": "30",
              "width": "10",
              "height": "10",
              "rx": "3",
              "fill": "#1B241E",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "72",
              "y": "22",
              "width": "26",
              "height": "26",
              "rx": "7",
              "fill": "#236B43",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "77.5",
              "y": "27.5",
              "width": "15",
              "height": "15",
              "rx": "4",
              "fill": "#FFFFFF",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "80",
              "y": "30",
              "width": "10",
              "height": "10",
              "rx": "3",
              "fill": "#1B241E",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "22",
              "y": "72",
              "width": "26",
              "height": "26",
              "rx": "7",
              "fill": "#236B43",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "27.5",
              "y": "77.5",
              "width": "15",
              "height": "15",
              "rx": "4",
              "fill": "#FFFFFF",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "30",
              "y": "80",
              "width": "10",
              "height": "10",
              "rx": "3",
              "fill": "#1B241E",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "54",
              "y": "24",
              "width": "8.5",
              "height": "8.5",
              "rx": "2.6",
              "fill": "#1B241E",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "64.5",
              "y": "24",
              "width": "7",
              "height": "7",
              "rx": "2.2",
              "fill": "#236B43",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "59.5",
              "y": "34.5",
              "width": "8",
              "height": "8",
              "rx": "2.5",
              "fill": "#1B241E",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "24",
              "y": "56",
              "width": "7.5",
              "height": "7.5",
              "rx": "2.3",
              "fill": "#236B43",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "35",
              "y": "56",
              "width": "7",
              "height": "7",
              "rx": "2.2",
              "fill": "#1B241E",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "25",
              "y": "66",
              "width": "6.5",
              "height": "6.5",
              "rx": "2",
              "fill": "#1B241E",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "76",
              "y": "54",
              "width": "8.5",
              "height": "8.5",
              "rx": "2.6",
              "fill": "#236B43",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "87",
              "y": "54",
              "width": "7.5",
              "height": "7.5",
              "rx": "2.3",
              "fill": "#1B241E",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "86.5",
              "y": "64.5",
              "width": "8",
              "height": "8",
              "rx": "2.5",
              "fill": "#236B43",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "77",
              "y": "65",
              "width": "6.5",
              "height": "6.5",
              "rx": "2",
              "fill": "#1B241E",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "52",
              "y": "76",
              "width": "8.5",
              "height": "8.5",
              "rx": "2.6",
              "fill": "#1B241E",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "62.5",
              "y": "76",
              "width": "8.5",
              "height": "8.5",
              "rx": "2.6",
              "fill": "#236B43",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "52",
              "y": "86.5",
              "width": "8.5",
              "height": "8.5",
              "rx": "2.6",
              "fill": "#236B43",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "62.5",
              "y": "86.5",
              "width": "8.5",
              "height": "8.5",
              "rx": "2.6",
              "fill": "#1B241E",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "76",
              "y": "76",
              "width": "9.5",
              "height": "9.5",
              "rx": "2.8",
              "fill": "#1B241E",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "87.5",
              "y": "76",
              "width": "7.5",
              "height": "7.5",
              "rx": "2.2",
              "fill": "#236B43",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "76",
              "y": "87.5",
              "width": "7.5",
              "height": "7.5",
              "rx": "2.2",
              "fill": "#236B43",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "86.5",
              "y": "86",
              "width": "9",
              "height": "9",
              "rx": "2.8",
              "fill": "#1B241E",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "46",
              "y": "46",
              "width": "28",
              "height": "28",
              "rx": "9",
              "fill": "#FDECA8",
              "strokeWidth": "2.6"
            }
          ],
          [
            "ellipse",
            {
              "cx": "57.5",
              "cy": "61.5",
              "rx": "7",
              "ry": "9.6",
              "transform": "rotate(-32 57.5 61.5)",
              "fill": "#B57B4C",
              "strokeWidth": "2.4"
            }
          ],
          [
            "path",
            {
              "d": "M52.8 65.8C56.2 62 55 57.6 61.8 54.6",
              "strokeWidth": "2.2"
            }
          ],
          [
            "path",
            {
              "d": "M61 52C63 47.5 67.5 46 71.3 47C69.4 51.4 65.6 53.6 61 52Z",
              "fill": "#236B43",
              "strokeWidth": "2.2"
            }
          ]
        ]
      ]
    ]
  ],
  "counter_stand": [
    "svg",
    {
      "viewBox": "0 0 160 190",
      "aria-hidden": "true"
    },
    [
      [
        "g",
        {
          "fill": "none",
          "stroke": "#1B241E",
          "strokeWidth": "3.2",
          "strokeLinecap": "round",
          "strokeLinejoin": "round"
        },
        [
          [
            "circle",
            {
              "cx": "80",
              "cy": "84",
              "r": "68",
              "fill": "#CFEAD9",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "17",
              "cy": "42",
              "r": "4",
              "fill": "#D9744A",
              "stroke": "none"
            }
          ],
          [
            "circle",
            {
              "cx": "148",
              "cy": "68",
              "r": "4.5",
              "fill": "#FDECA8",
              "stroke": "none"
            }
          ],
          [
            "path",
            {
              "d": "M143 28v9M138.5 32.5h9",
              "stroke": "#E5A23C",
              "strokeWidth": "2.8"
            }
          ],
          [
            "path",
            {
              "d": "M23 88c-6-2-8-8-6-14c6 2 8 8 6 14Z",
              "fill": "#639E7C",
              "stroke": "none"
            }
          ],
          [
            "path",
            {
              "d": "M71 160h18l7 18H64Z",
              "fill": "#B57B4C"
            }
          ],
          [
            "rect",
            {
              "x": "44",
              "y": "175",
              "width": "72",
              "height": "10",
              "rx": "5",
              "fill": "#B57B4C"
            }
          ],
          [
            "path",
            {
              "d": "M16 148v9a64 11 0 0 0 128 0v-9Z",
              "fill": "#B57B4C"
            }
          ],
          [
            "ellipse",
            {
              "cx": "80",
              "cy": "148",
              "rx": "64",
              "ry": "11",
              "fill": "#B57B4C"
            }
          ],
          [
            "path",
            {
              "d": "M30 151c10 4 22 5 32 4M102 157c8 0 15 1 20 3",
              "stroke": "#FAF7F0",
              "strokeWidth": "2.4",
              "opacity": ".55"
            }
          ],
          [
            "rect",
            {
              "x": "36",
              "y": "18",
              "width": "94",
              "height": "120",
              "rx": "14",
              "transform": "rotate(5 83 78)",
              "fill": "#FDECA8"
            }
          ],
          [
            "rect",
            {
              "x": "32",
              "y": "22",
              "width": "96",
              "height": "120",
              "rx": "13",
              "fill": "#FFFFFF"
            }
          ],
          [
            "rect",
            {
              "x": "48",
              "y": "34",
              "width": "20",
              "height": "20",
              "rx": "5",
              "fill": "#236B43",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "52",
              "y": "38",
              "width": "12",
              "height": "12",
              "rx": "3",
              "fill": "#FFFFFF",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "55",
              "y": "41",
              "width": "6",
              "height": "6",
              "rx": "2",
              "fill": "#1B241E",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "92",
              "y": "34",
              "width": "20",
              "height": "20",
              "rx": "5",
              "fill": "#236B43",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "96",
              "y": "38",
              "width": "12",
              "height": "12",
              "rx": "3",
              "fill": "#FFFFFF",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "99",
              "y": "41",
              "width": "6",
              "height": "6",
              "rx": "2",
              "fill": "#1B241E",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "48",
              "y": "78",
              "width": "20",
              "height": "20",
              "rx": "5",
              "fill": "#236B43",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "52",
              "y": "82",
              "width": "12",
              "height": "12",
              "rx": "3",
              "fill": "#FFFFFF",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "55",
              "y": "85",
              "width": "6",
              "height": "6",
              "rx": "2",
              "fill": "#1B241E",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "72",
              "y": "35",
              "width": "8",
              "height": "8",
              "rx": "2.5",
              "fill": "#1B241E",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "83",
              "y": "35",
              "width": "7",
              "height": "7",
              "rx": "2.2",
              "fill": "#236B43",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "73",
              "y": "45",
              "width": "6.5",
              "height": "6.5",
              "rx": "2",
              "fill": "#236B43",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "24",
              "y": "56",
              "width": "7.5",
              "height": "7.5",
              "rx": "2.3",
              "fill": "#236B43",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "35",
              "y": "56",
              "width": "7",
              "height": "7",
              "rx": "2.2",
              "fill": "#1B241E",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "25",
              "y": "66",
              "width": "6.5",
              "height": "6.5",
              "rx": "2",
              "fill": "#1B241E",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "70",
              "y": "54",
              "width": "20",
              "height": "20",
              "rx": "6.5",
              "fill": "#FDECA8",
              "strokeWidth": "2.2"
            }
          ],
          [
            "ellipse",
            {
              "cx": "79",
              "cy": "65",
              "rx": "4.8",
              "ry": "6.6",
              "transform": "rotate(-32 79 65)",
              "fill": "#B57B4C",
              "strokeWidth": "2"
            }
          ],
          [
            "path",
            {
              "d": "M75.7 68.2C78.1 65.6 77.3 62.6 81.7 60.4",
              "strokeWidth": "1.8"
            }
          ],
          [
            "path",
            {
              "d": "M82 58.5C83.5 55.4 86.3 54.3 89 54.8C87.8 57.8 85.3 59.4 82 58.5Z",
              "fill": "#236B43",
              "strokeWidth": "2"
            }
          ],
          [
            "rect",
            {
              "x": "95",
              "y": "56",
              "width": "8",
              "height": "8",
              "rx": "2.5",
              "fill": "#236B43",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "105",
              "y": "56",
              "width": "7",
              "height": "7",
              "rx": "2.2",
              "fill": "#1B241E",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "96",
              "y": "66",
              "width": "7",
              "height": "7",
              "rx": "2.2",
              "fill": "#1B241E",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "105.5",
              "y": "66",
              "width": "6.5",
              "height": "6.5",
              "rx": "2",
              "fill": "#236B43",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "72",
              "y": "78",
              "width": "8",
              "height": "8",
              "rx": "2.5",
              "fill": "#1B241E",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "82.5",
              "y": "78",
              "width": "7.5",
              "height": "7.5",
              "rx": "2.3",
              "fill": "#236B43",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "72",
              "y": "88.5",
              "width": "7.5",
              "height": "7.5",
              "rx": "2.3",
              "fill": "#236B43",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "82",
              "y": "88",
              "width": "8",
              "height": "8",
              "rx": "2.5",
              "fill": "#1B241E",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "94",
              "y": "78",
              "width": "8.5",
              "height": "8.5",
              "rx": "2.6",
              "fill": "#1B241E",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "104.5",
              "y": "78",
              "width": "6.5",
              "height": "6.5",
              "rx": "2",
              "fill": "#236B43",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "94",
              "y": "88",
              "width": "6.5",
              "height": "6.5",
              "rx": "2",
              "fill": "#236B43",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "102.5",
              "y": "86.5",
              "width": "8",
              "height": "8",
              "rx": "2.5",
              "fill": "#1B241E",
              "stroke": "none"
            }
          ],
          [
            "rect",
            {
              "x": "43",
              "y": "108",
              "width": "74",
              "height": "22",
              "rx": "11",
              "fill": "#FDECA8",
              "strokeWidth": "2.4"
            }
          ],
          [
            "text",
            {
              "x": "80",
              "y": "123",
              "fontFamily": "Trebuchet MS,sans-serif",
              "fontSize": "13",
              "fontWeight": "700",
              "textAnchor": "middle",
              "fill": "#1B241E",
              "stroke": "none"
            },
            [
              "{{CODE}}"
            ]
          ],
          [
            "rect",
            {
              "x": "62",
              "y": "14",
              "width": "36",
              "height": "13",
              "rx": "3.5",
              "transform": "rotate(-3 80 20)",
              "fill": "#639E7C",
              "strokeWidth": "2.6"
            }
          ]
        ]
      ]
    ]
  ]
} as const;

export const QALART_TICKET_ART_AST = {
  "cafe": [
    "svg",
    {
      "className": "q-art-bg",
      "viewBox": "0 0 368 180",
      "preserveAspectRatio": "xMaxYMax slice",
      "shapeRendering": "geometricPrecision",
      "aria-hidden": "true"
    },
    [
      [
        "defs",
        {},
        [
          [
            "radialGradient",
            {
              "id": "qaGlow"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FDECA8",
                  "stopOpacity": "0.34"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.55",
                  "stopColor": "#FDECA8",
                  "stopOpacity": "0.12"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#FDECA8",
                  "stopOpacity": "0"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "qaHill1",
              "x1": "0",
              "y1": "0",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#4AA873",
                  "stopOpacity": "0.42"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#3C9563",
                  "stopOpacity": "0.16"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "qaHill2",
              "x1": "0",
              "y1": "0",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#155034",
                  "stopOpacity": "0.75"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#0C3120",
                  "stopOpacity": "0.75"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "qaLeafA",
              "data-natural": "",
              "x1": "0",
              "y1": "0",
              "x2": "1",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#8FD3A6"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#3F9466"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "qaLeafB",
              "data-natural": "",
              "x1": "0",
              "y1": "0",
              "x2": "1",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#6FBF8D"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#2C7750"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "qaCup",
              "x1": "0",
              "y1": "0",
              "x2": "1",
              "y2": "0"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFFFFF"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.55",
                  "stopColor": "#FBF6EA"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.82",
                  "stopColor": "#EBDFC6"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#D9C8A8"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "qaBand",
              "x1": "0",
              "y1": "0",
              "x2": "1",
              "y2": "0"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#EC9366"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.55",
                  "stopColor": "#D9744A"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#A84E2C"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "qaSaucer",
              "x1": "0",
              "y1": "0",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FBF4E2"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#D8C6A0"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "qaSaucerSide",
              "x1": "0",
              "y1": "0",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#D5C198"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#A98F65"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "qaCoffee",
              "x1": "0",
              "y1": "0",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#6C3B1D"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.6",
                  "stopColor": "#94592F"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#B97B47"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "qaCrust",
              "x1": "0",
              "y1": "0",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FACF72"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.5",
                  "stopColor": "#E99B33"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#B5621B"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "qaBean",
              "x1": "0",
              "y1": "0",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#A8673A"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#5E3216"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "qaSteam",
              "x1": "0",
              "y1": "50",
              "x2": "0",
              "y2": "101",
              "gradientUnits": "userSpaceOnUse"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFFFFF",
                  "stopOpacity": "0"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.45",
                  "stopColor": "#FFFFFF",
                  "stopOpacity": "0.8"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#FFFFFF",
                  "stopOpacity": "0"
                }
              ]
            ]
          ]
        ]
      ],
      [
        "ellipse",
        {
          "cx": "303",
          "cy": "112",
          "rx": "92",
          "ry": "86",
          "fill": "url(#qaGlow)"
        }
      ],
      [
        "circle",
        {
          "cx": "303",
          "cy": "112",
          "r": "63",
          "fill": "none",
          "stroke": "#FAF7F0",
          "strokeWidth": ".8",
          "opacity": ".13"
        }
      ],
      [
        "circle",
        {
          "cx": "303",
          "cy": "112",
          "r": "76",
          "fill": "none",
          "stroke": "#FAF7F0",
          "strokeWidth": ".8",
          "strokeDasharray": "1 5",
          "strokeLinecap": "round",
          "opacity": ".22"
        }
      ],
      [
        "path",
        {
          "d": "M0 158C52 138 98 172 166 160S264 126 368 146V180H0Z",
          "fill": "url(#qaHill1)"
        }
      ],
      [
        "path",
        {
          "d": "M0 158C52 138 98 172 166 160S264 126 368 146",
          "fill": "none",
          "stroke": "#8FD3A6",
          "strokeWidth": "0.8",
          "strokeLinecap": "round",
          "strokeLinejoin": "round",
          "opacity": "0.28"
        }
      ],
      [
        "path",
        {
          "d": "M0 172C70 156 132 180 208 170S312 153 368 164V180H0Z",
          "fill": "url(#qaHill2)"
        }
      ],
      [
        "g",
        {
          "className": "q-art-obj"
        },
        [
          [
            "path",
            {
              "d": "M272 154C258 142 248 126 245 103",
              "fill": "none",
              "stroke": "#2E7A52",
              "strokeWidth": "1.8",
              "strokeLinecap": "round",
              "strokeLinejoin": "round"
            }
          ],
          [
            "path",
            {
              "d": "M256.0 135.0 C256.7 123.2 236.9 113.7 220.0 116.0 C226.2 128.7 245.0 140.1 256.0 135.0Z",
              "fill": "url(#qaLeafB)",
              "stroke": "#12301F",
              "strokeWidth": "1.3",
              "strokeLinecap": "round",
              "strokeLinejoin": "round"
            }
          ],
          [
            "path",
            {
              "d": "M256.0 135.0 C256.7 123.2 236.9 113.7 220.0 116.0 Q238.3 125.0 256.0 135.0Z",
              "fill": "#0F3A24",
              "opacity": "0.16"
            }
          ],
          [
            "path",
            {
              "d": "M255.3 134.6 Q238.4 124.8 223.6 117.9",
              "fill": "none",
              "stroke": "#D6F2DF",
              "strokeWidth": "1",
              "strokeLinecap": "round",
              "strokeLinejoin": "round",
              "opacity": "0.75"
            }
          ],
          [
            "path",
            {
              "d": "M246.0 111.0 C253.8 104.2 247.6 85.5 236.0 76.0 C231.8 87.8 236.2 107.0 246.0 111.0Z",
              "fill": "url(#qaLeafA)",
              "stroke": "#12301F",
              "strokeWidth": "1.3",
              "strokeLinecap": "round",
              "strokeLinejoin": "round"
            }
          ],
          [
            "path",
            {
              "d": "M251.0 124.0 C260.1 124.2 269.8 106.6 270.0 92.0 C259.4 97.8 248.4 114.6 251.0 124.0Z",
              "fill": "url(#qaLeafB)",
              "stroke": "#12301F",
              "strokeWidth": "1.3",
              "strokeLinecap": "round",
              "strokeLinejoin": "round"
            }
          ],
          [
            "path",
            {
              "d": "M338 150C346 136 353 124 355 108",
              "fill": "none",
              "stroke": "#2E7A52",
              "strokeWidth": "1.8",
              "strokeLinecap": "round",
              "strokeLinejoin": "round"
            }
          ],
          [
            "path",
            {
              "d": "M354.0 114.0 C363.5 113.2 369.3 95.7 366.0 82.0 C356.3 88.6 349.0 105.5 354.0 114.0Z",
              "fill": "url(#qaLeafA)",
              "stroke": "#12301F",
              "strokeWidth": "1.3",
              "strokeLinecap": "round",
              "strokeLinejoin": "round"
            }
          ],
          [
            "path",
            {
              "d": "M346.0 135.0 C352.3 139.6 363.9 132.1 368.0 122.0 C359.0 120.8 346.7 127.2 346.0 135.0Z",
              "fill": "url(#qaLeafB)",
              "stroke": "#12301F",
              "strokeWidth": "1.3",
              "strokeLinecap": "round",
              "strokeLinejoin": "round"
            }
          ],
          [
            "g",
            {
              "className": "q-steam",
              "fill": "none",
              "stroke": "url(#qaSteam)",
              "strokeLinecap": "round"
            },
            [
              [
                "path",
                {
                  "d": "M290 98C281 89 298 82 290 72C285 65 288 61 292 57",
                  "strokeWidth": "3.200"
                }
              ],
              [
                "path",
                {
                  "d": "M305 96C295 86 316 78 305 66C299 59 302 54 307 50",
                  "strokeWidth": "4"
                }
              ],
              [
                "path",
                {
                  "d": "M319 98C312 90 327 84 319 75C315 70 317 66 320 63",
                  "strokeWidth": "2.600"
                }
              ]
            ]
          ],
          [
            "ellipse",
            {
              "cx": "304",
              "cy": "167",
              "rx": "62",
              "ry": "7",
              "fill": "#06190F",
              "opacity": "0.3"
            }
          ],
          [
            "ellipse",
            {
              "cx": "303",
              "cy": "160.5",
              "rx": "57",
              "ry": "11",
              "fill": "url(#qaSaucerSide)",
              "stroke": "#12301F",
              "strokeWidth": "1.5"
            }
          ],
          [
            "ellipse",
            {
              "cx": "303",
              "cy": "157.5",
              "rx": "57",
              "ry": "10.5",
              "fill": "url(#qaSaucer)",
              "stroke": "#12301F",
              "strokeWidth": "1.5"
            }
          ],
          [
            "ellipse",
            {
              "cx": "303",
              "cy": "156.5",
              "rx": "46",
              "ry": "7.4",
              "fill": "none",
              "stroke": "#C9A24E",
              "strokeWidth": "1"
            }
          ],
          [
            "ellipse",
            {
              "cx": "303",
              "cy": "156",
              "rx": "27",
              "ry": "4.4",
              "fill": "#C7B28A",
              "opacity": "0.75"
            }
          ],
          [
            "path",
            {
              "d": "M334 113C353 108 363 118 358 128C354 137 343 143 328 143",
              "fill": "none",
              "stroke": "#12301F",
              "strokeWidth": "10.5",
              "strokeLinecap": "round",
              "strokeLinejoin": "round"
            }
          ],
          [
            "path",
            {
              "d": "M334 113C353 108 363 118 358 128C354 137 343 143 328 143",
              "fill": "none",
              "stroke": "#F1E8D4",
              "strokeWidth": "7.2",
              "strokeLinecap": "round",
              "strokeLinejoin": "round"
            }
          ],
          [
            "path",
            {
              "d": "M268 105C268 126 275 143 287 150.500Q289 156.500 294 157H312Q317 156.500 319 150.500C331 143 338 126 338 105Z",
              "fill": "url(#qaCup)"
            }
          ],
          [
            "path",
            {
              "d": "M269.300 122C290 129.500 316 129.500 336.700 122C335.500 128 333.500 133 331 137C312 143.500 294 143.500 275 137C272.500 133 270.500 128 269.300 122Z",
              "fill": "url(#qaBand)"
            }
          ],
          [
            "path",
            {
              "d": "M268 105C268 126 275 143 287 150.500Q289 156.500 294 157H312Q317 156.500 319 150.500C331 143 338 126 338 105Z",
              "fill": "none",
              "stroke": "#12301F",
              "strokeWidth": "1.8",
              "strokeLinecap": "round",
              "strokeLinejoin": "round"
            }
          ],
          [
            "ellipse",
            {
              "cx": "303",
              "cy": "105",
              "rx": "35",
              "ry": "8.2",
              "fill": "#FFFDF7",
              "stroke": "#12301F",
              "strokeWidth": "1.8"
            }
          ],
          [
            "ellipse",
            {
              "cx": "303",
              "cy": "105.3",
              "rx": "30.8",
              "ry": "5.9",
              "fill": "url(#qaCoffee)",
              "stroke": "#4A2710",
              "strokeWidth": "0.9"
            }
          ],
          [
            "g",
            {
              "transform": "translate(240 164)"
            },
            [
              [
                "ellipse",
                {
                  "cx": "1",
                  "cy": "8",
                  "rx": "44",
                  "ry": "4.5",
                  "fill": "#06190F",
                  "opacity": "0.28"
                }
              ],
              [
                "path",
                {
                  "d": "M0 -30C-12 -30 -18 -16 -17 4C-16.500 7 -13 8 -10 7C-4 5 4 5 10 7C13 8 16.500 7 17 4C18 -16 12 -30 0 -30Z",
                  "fill": "url(#qaCrust)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.4"
                }
              ],
              [
                "path",
                {
                  "d": "M-14 -23C-24 -23 -32 -13 -33 2C-33 8 -27 10 -22 8C-18 7 -15 6 -11 7C-9 -4 -10 -16 -14 -23Z",
                  "fill": "url(#qaCrust)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.4"
                }
              ],
              [
                "path",
                {
                  "d": "M14 -23C24 -23 32 -13 33 2C33 8 27 10 22 8C18 7 15 6 11 7C9 -4 10 -16 14 -23Z",
                  "fill": "url(#qaCrust)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.4"
                }
              ]
            ]
          ],
          [
            "path",
            {
              "d": "M236 55 Q237.12 60.88 243 62 Q237.12 63.12 236 69 Q234.88 63.12 229 62 Q234.88 60.88 236 55Z",
              "fill": "#FDECA8"
            }
          ],
          [
            "path",
            {
              "d": "M352 57 Q352.8 61.2 357 62 Q352.8 62.8 352 67 Q351.2 62.8 347 62 Q351.2 61.2 352 57Z",
              "fill": "#FDECA8"
            }
          ]
        ]
      ]
    ]
  ],
  "restaurant": [
    "svg",
    {
      "className": "q-art-bg",
      "viewBox": "0 0 368 180",
      "preserveAspectRatio": "xMaxYMax slice",
      "shapeRendering": "geometricPrecision",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "defs",
        {},
        [
          [
            "radialGradient",
            {
              "id": "rt-gl"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FDECA8",
                  "stopOpacity": ".34"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.55",
                  "stopColor": "#FDECA8",
                  "stopOpacity": ".12"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#FDECA8",
                  "stopOpacity": "0"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rt-h1",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#4AA873",
                  "stopOpacity": ".42"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#3C9563",
                  "stopOpacity": ".16"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rt-h2",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#155034",
                  "stopOpacity": ".75"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#0C3120",
                  "stopOpacity": ".75"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rt-la",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#8FD3A6"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#3F9466"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rt-lb",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#6FBF8D"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#2C7750"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rt-dm",
              "y2": ".25"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFFFFF"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.28",
                  "stopColor": "#FCF7EC"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.56",
                  "stopColor": "#EDE1C9"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.8",
                  "stopColor": "#D7C29D"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#B99C70"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rt-ds",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#8C6A3C",
                  "stopOpacity": "0"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#6E4B22",
                  "stopOpacity": ".4"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rt-rm"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFFDF6"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.35",
                  "stopColor": "#F5E9D2"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.7",
                  "stopColor": "#DCC39A"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#B89A6B"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rt-pl",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFFDF7"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.55",
                  "stopColor": "#F6EEDC"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#DFCEAD"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rt-ps",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#D5C198"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.6",
                  "stopColor": "#B89E73"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#9B8058"
                }
              ]
            ]
          ],
          [
            "radialGradient",
            {
              "id": "rt-pw",
              "cy": ".35",
              "r": ".7"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#F7EBD3"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.6",
                  "stopColor": "#E3D1AE"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#C9B187"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rt-go"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFE9A6"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.45",
                  "stopColor": "#FFD36E"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.8",
                  "stopColor": "#F2B441"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#D88A1F"
                }
              ]
            ]
          ],
          [
            "radialGradient",
            {
              "id": "rt-gb",
              "cx": ".35",
              "cy": ".3",
              "r": ".8"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFF6D2"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.4",
                  "stopColor": "#FFD36E"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.8",
                  "stopColor": "#F2B441"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#D88A1F"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rt-np",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#EC9366"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.55",
                  "stopColor": "#D9744A"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#B55230"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rt-lm",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFE08A"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.55",
                  "stopColor": "#F2B441"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#D88A1F"
                }
              ]
            ]
          ],
          [
            "radialGradient",
            {
              "id": "rt-lf",
              "cx": ".4",
              "cy": ".35",
              "r": ".8"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFF7D6"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.65",
                  "stopColor": "#FFE08A"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#F2B441"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rt-st",
              "x1": "0",
              "y1": "24",
              "x2": "0",
              "y2": "78",
              "gradientUnits": "userSpaceOnUse"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFFFFF",
                  "stopOpacity": "0"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.45",
                  "stopColor": "#FFFFFF",
                  "stopOpacity": ".85"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#FFFFFF",
                  "stopOpacity": "0"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rt-gt"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFFFFF",
                  "stopOpacity": "0"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.5",
                  "stopColor": "#FFFFFF",
                  "stopOpacity": ".72"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#FFFFFF",
                  "stopOpacity": "0"
                }
              ]
            ]
          ],
          [
            "clipPath",
            {
              "id": "rt-dc"
            },
            [
              [
                "path",
                {
                  "d": "M230 145C230 107 254 80 296 80C338 80 362 107 362 145Z"
                }
              ]
            ]
          ]
        ]
      ],
      [
        "ellipse",
        {
          "cx": "296",
          "cy": "106",
          "rx": "92",
          "ry": "86",
          "fill": "url(#rt-gl)"
        }
      ],
      [
        "circle",
        {
          "cx": "296",
          "cy": "106",
          "r": "64",
          "fill": "none",
          "stroke": "#FAF7F0",
          "strokeWidth": "0.8",
          "opacity": ".13"
        }
      ],
      [
        "circle",
        {
          "cx": "296",
          "cy": "106",
          "r": "77",
          "fill": "none",
          "stroke": "#FAF7F0",
          "strokeWidth": "0.8",
          "strokeDasharray": "1 5",
          "opacity": ".22"
        }
      ],
      [
        "path",
        {
          "d": "M0 158C52 138 98 172 166 160S264 126 368 146V180H0Z",
          "fill": "url(#rt-h1)"
        }
      ],
      [
        "path",
        {
          "d": "M0 158C52 138 98 172 166 160S264 126 368 146",
          "fill": "none",
          "stroke": "#8FD3A6",
          "strokeWidth": "0.8",
          "opacity": ".28"
        }
      ],
      [
        "path",
        {
          "d": "M0 172C70 156 132 180 208 170S312 153 368 164V180H0Z",
          "fill": "url(#rt-h2)"
        }
      ],
      [
        "g",
        {
          "className": "q-art-obj"
        },
        [
          [
            "path",
            {
              "d": "M252 148C247 137 242 125 234 113",
              "fill": "none",
              "stroke": "#2E7A52",
              "strokeWidth": "1.8"
            }
          ],
          [
            "path",
            {
              "d": "M238 122C229 126 218 120 214 108C225 107 236 112 238 122Z",
              "fill": "url(#rt-la)",
              "stroke": "#12301F",
              "strokeWidth": "1.3"
            }
          ],
          [
            "path",
            {
              "d": "M236 120Q228 113 217 110",
              "fill": "none",
              "stroke": "#D6F2DF",
              "strokeWidth": "1",
              "opacity": ".75"
            }
          ],
          [
            "g",
            {
              "className": "q-steam q-rt-steam",
              "fill": "none",
              "stroke": "url(#rt-st)"
            },
            [
              [
                "path",
                {
                  "d": "M281 73C272 64 289 57 281 47C277 42 279 38 283 34",
                  "strokeWidth": "3.2"
                }
              ],
              [
                "path",
                {
                  "d": "M302 72C291 62 312 53 301 41C295 34 299 29 303 25",
                  "strokeWidth": "4"
                }
              ],
              [
                "path",
                {
                  "d": "M319 73C312 65 326 58 319 49C315 44 317 40 320 37",
                  "strokeWidth": "2.6"
                }
              ]
            ]
          ],
          [
            "ellipse",
            {
              "cx": "295",
              "cy": "168.5",
              "rx": "72",
              "ry": "7",
              "fill": "#06190F",
              "opacity": ".3"
            }
          ],
          [
            "ellipse",
            {
              "cx": "207",
              "cy": "159",
              "rx": "22",
              "ry": "4.5",
              "fill": "#06190F",
              "opacity": ".24"
            }
          ],
          [
            "g",
            {},
            [
              [
                "path",
                {
                  "d": "M188 148C192 137 202 127 217 123C227 127 234 134 238 143L224 151L192 153Z",
                  "fill": "url(#rt-np)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.7"
                }
              ],
              [
                "path",
                {
                  "d": "M199 145C205 137 214 130 222 127",
                  "fill": "none",
                  "stroke": "#8F3F22",
                  "strokeWidth": "1.2",
                  "opacity": ".45"
                }
              ],
              [
                "path",
                {
                  "d": "M191 147C205 141 220 138 234 139",
                  "fill": "none",
                  "stroke": "#FFE6C7",
                  "strokeWidth": "1.4",
                  "opacity": ".6"
                }
              ],
              [
                "path",
                {
                  "d": "M193 150.5L222 148.5",
                  "fill": "none",
                  "stroke": "#FFE6C7",
                  "strokeWidth": "1",
                  "opacity": ".4"
                }
              ]
            ]
          ],
          [
            "ellipse",
            {
              "cx": "296",
              "cy": "155",
              "rx": "71",
              "ry": "11.5",
              "fill": "url(#rt-ps)",
              "stroke": "#12301F",
              "strokeWidth": "1.6"
            }
          ],
          [
            "ellipse",
            {
              "cx": "296",
              "cy": "152",
              "rx": "71",
              "ry": "11.5",
              "fill": "url(#rt-pl)",
              "stroke": "#12301F",
              "strokeWidth": "1.8"
            }
          ],
          [
            "ellipse",
            {
              "cx": "296",
              "cy": "151.5",
              "rx": "64.5",
              "ry": "9.8",
              "fill": "none",
              "stroke": "#C99A45",
              "strokeWidth": "1.6",
              "strokeDasharray": "0.6 5.2",
              "opacity": ".65"
            }
          ],
          [
            "ellipse",
            {
              "cx": "296",
              "cy": "151.5",
              "rx": "57.5",
              "ry": "8.4",
              "fill": "none",
              "stroke": "#C9A24E",
              "strokeWidth": "1",
              "opacity": ".85"
            }
          ],
          [
            "ellipse",
            {
              "cx": "296",
              "cy": "151.5",
              "rx": "47.5",
              "ry": "6.8",
              "fill": "url(#rt-pw)"
            }
          ],
          [
            "ellipse",
            {
              "cx": "296",
              "cy": "150.5",
              "rx": "67",
              "ry": "4.2",
              "fill": "#12301F",
              "opacity": ".12"
            }
          ],
          [
            "path",
            {
              "d": "M230 145C230 107 254 80 296 80C338 80 362 107 362 145Z",
              "fill": "url(#rt-dm)"
            }
          ],
          [
            "g",
            {
              "clipPath": "url(#rt-dc)"
            },
            [
              [
                "rect",
                {
                  "x": "224",
                  "y": "76",
                  "width": "144",
                  "height": "74",
                  "fill": "url(#rt-ds)",
                  "opacity": ".6"
                }
              ],
              [
                "path",
                {
                  "d": "M241 131C246 110 264 93 291 88",
                  "fill": "none",
                  "stroke": "#FFFFFF",
                  "strokeWidth": "5.2",
                  "opacity": ".78"
                }
              ],
              [
                "path",
                {
                  "d": "M300 89C312 90 322 94 331 100",
                  "fill": "none",
                  "stroke": "#FFFFFF",
                  "strokeWidth": "2.2",
                  "opacity": ".45"
                }
              ],
              [
                "path",
                {
                  "d": "M350 127C354 132 356 136 358 141",
                  "fill": "none",
                  "stroke": "#FFE7B0",
                  "strokeWidth": "2.4",
                  "opacity": ".55"
                }
              ],
              [
                "path",
                {
                  "d": "M240 137C260 143 332 143 356 135",
                  "fill": "none",
                  "stroke": "#FFF8E8",
                  "strokeWidth": "1.4",
                  "opacity": ".36"
                }
              ],
              [
                "path",
                {
                  "className": "q-shimmer q-rt-glint",
                  "d": "M282 74L297 74L264 152L249 152Z",
                  "fill": "url(#rt-gt)"
                }
              ]
            ]
          ],
          [
            "path",
            {
              "d": "M230 145C230 107 254 80 296 80C338 80 362 107 362 145Z",
              "fill": "none",
              "stroke": "#12301F",
              "strokeWidth": "1.8"
            }
          ],
          [
            "rect",
            {
              "x": "225",
              "y": "141",
              "width": "142",
              "height": "7.5",
              "rx": "3.75",
              "fill": "url(#rt-rm)",
              "stroke": "#12301F",
              "strokeWidth": "1.8"
            }
          ],
          [
            "path",
            {
              "d": "M231 142.8H361",
              "fill": "none",
              "stroke": "#FFFFFF",
              "strokeWidth": "1.2",
              "opacity": ".5"
            }
          ],
          [
            "path",
            {
              "d": "M228 147.4H364",
              "fill": "none",
              "stroke": "#12301F",
              "strokeWidth": "1",
              "opacity": ".2"
            }
          ],
          [
            "ellipse",
            {
              "cx": "296",
              "cy": "80",
              "rx": "10",
              "ry": "3.2",
              "fill": "url(#rt-go)",
              "stroke": "#12301F",
              "strokeWidth": "1.5"
            }
          ],
          [
            "path",
            {
              "d": "M291.5 80V72.5Q291.5 69.5 294.5 69.5H297.5Q300.5 69.5 300.5 72.5V80Z",
              "fill": "url(#rt-go)",
              "stroke": "#12301F",
              "strokeWidth": "1.6"
            }
          ],
          [
            "circle",
            {
              "cx": "296",
              "cy": "64",
              "r": "7.6",
              "fill": "url(#rt-gb)",
              "stroke": "#12301F",
              "strokeWidth": "1.8"
            }
          ],
          [
            "ellipse",
            {
              "cx": "293.4",
              "cy": "61.6",
              "rx": "2.3",
              "ry": "1.4",
              "transform": "rotate(-28 293.4 61.6)",
              "fill": "#FFFFFF",
              "opacity": ".8"
            }
          ],
          [
            "path",
            {
              "d": "M302 67.5C304 70 303.5 72.5 301 74",
              "fill": "none",
              "stroke": "#B36A1C",
              "strokeWidth": "1.1",
              "opacity": ".5"
            }
          ],
          [
            "g",
            {},
            [
              [
                "path",
                {
                  "d": "M208 148C222 145 239 141 257 137",
                  "fill": "none",
                  "stroke": "#2E7A52",
                  "strokeWidth": "1.8"
                }
              ],
              [
                "path",
                {
                  "d": "M224 143C217 138 210 140 206 148C213 149 219 147 224 143Z",
                  "fill": "url(#rt-lb)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.2"
                }
              ],
              [
                "path",
                {
                  "d": "M222 143.5Q215 143 209 147",
                  "fill": "none",
                  "stroke": "#D6F2DF",
                  "strokeWidth": "0.9",
                  "opacity": ".75"
                }
              ],
              [
                "path",
                {
                  "d": "M215 146C215 138 221 134 228 135C226 141 221 145 215 146Z",
                  "fill": "url(#rt-lb)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.2"
                }
              ],
              [
                "path",
                {
                  "d": "M217 144Q221 139 226 136",
                  "fill": "none",
                  "stroke": "#D6F2DF",
                  "strokeWidth": "0.9",
                  "opacity": ".7"
                }
              ],
              [
                "path",
                {
                  "d": "M240 141C243 134 250 131 257 133C254 139 247 142 240 141Z",
                  "fill": "url(#rt-la)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.2"
                }
              ],
              [
                "path",
                {
                  "d": "M242 140Q249 136 255 134",
                  "fill": "none",
                  "stroke": "#D6F2DF",
                  "strokeWidth": "0.9",
                  "opacity": ".75"
                }
              ]
            ]
          ],
          [
            "g",
            {},
            [
              [
                "path",
                {
                  "d": "M331 150C333 139 344 132 357 133C361 138 357 148 345 152C340 153.5 334 152.5 331 150Z",
                  "fill": "url(#rt-lm)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.6"
                }
              ],
              [
                "path",
                {
                  "d": "M336 147.5C338 140.5 346 136 354 136.5C354.5 141 350 146.5 343 149C340 150 337 149.5 336 147.5Z",
                  "fill": "url(#rt-lf)",
                  "stroke": "#B77A22",
                  "strokeWidth": "0.9"
                }
              ],
              [
                "path",
                {
                  "d": "M345 137.5L341 147.5M350 137L346.5 148.2",
                  "fill": "none",
                  "stroke": "#E1A43A",
                  "strokeWidth": "0.9",
                  "opacity": ".8"
                }
              ],
              [
                "path",
                {
                  "d": "M342.5 136L338.8 149.5",
                  "fill": "none",
                  "stroke": "#8F441F",
                  "strokeWidth": "1.3",
                  "opacity": ".32"
                }
              ],
              [
                "path",
                {
                  "d": "M336.5 141.5C341 136 348 134 353 135",
                  "fill": "none",
                  "stroke": "#FFFFFF",
                  "strokeWidth": "1.4",
                  "opacity": ".65"
                }
              ]
            ]
          ],
          [
            "g",
            {
              "fill": "#FDECA8"
            },
            [
              [
                "path",
                {
                  "className": "q-twinkle q-tw-d1",
                  "transform": "translate(232 64) scale(.8)",
                  "d": "M0 -7Q1.1 -1.1 7 0Q1.1 1.1 0 7Q-1.1 1.1 -7 0Q-1.1 -1.1 0 -7Z"
                }
              ],
              [
                "path",
                {
                  "className": "q-twinkle q-tw-d2",
                  "transform": "translate(352 51) scale(.95)",
                  "d": "M0 -7Q1.1 -1.1 7 0Q1.1 1.1 0 7Q-1.1 1.1 -7 0Q-1.1 -1.1 0 -7Z"
                }
              ],
              [
                "path",
                {
                  "className": "q-twinkle q-tw-d3",
                  "transform": "translate(269 34) scale(.62)",
                  "d": "M0 -7Q1.1 -1.1 7 0Q1.1 1.1 0 7Q-1.1 1.1 -7 0Q-1.1 -1.1 0 -7Z"
                }
              ]
            ]
          ]
        ]
      ]
    ]
  ],
  "clinic": [
    "svg",
    {
      "className": "q-art-bg",
      "viewBox": "0 0 368 180",
      "preserveAspectRatio": "xMaxYMax slice",
      "shapeRendering": "geometricPrecision",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "defs",
        {},
        [
          [
            "radialGradient",
            {
              "id": "cl-gl"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FDECA8",
                  "stopOpacity": ".34"
                }
              ],
              [
                "stop",
                {
                  "offset": ".55",
                  "stopColor": "#FDECA8",
                  "stopOpacity": ".12"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#FDECA8",
                  "stopOpacity": "0"
                }
              ]
            ]
          ],
          [
            "radialGradient",
            {
              "id": "cl-au"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FDECA8",
                  "stopOpacity": ".4"
                }
              ],
              [
                "stop",
                {
                  "offset": ".6",
                  "stopColor": "#FDECA8",
                  "stopOpacity": ".13"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#FDECA8",
                  "stopOpacity": "0"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "cl-h1",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#4AA873",
                  "stopOpacity": ".42"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#3C9563",
                  "stopOpacity": ".16"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "cl-h2",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#155034",
                  "stopOpacity": ".75"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#0C3120",
                  "stopOpacity": ".75"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "cl-la",
              "x2": "1",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#8FD3A6"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#3F9466"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "cl-bd",
              "x2": "1",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFE08A"
                }
              ],
              [
                "stop",
                {
                  "offset": ".45",
                  "stopColor": "#F2B441"
                }
              ],
              [
                "stop",
                {
                  "offset": ".82",
                  "stopColor": "#D88A1F"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#B56A22"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "cl-pp",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFFFFF"
                }
              ],
              [
                "stop",
                {
                  "offset": ".55",
                  "stopColor": "#FBF6EA"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#EFE2C8"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "cl-br",
              "x2": "1",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFF2C4"
                }
              ],
              [
                "stop",
                {
                  "offset": ".4",
                  "stopColor": "#FFD36E"
                }
              ],
              [
                "stop",
                {
                  "offset": ".8",
                  "stopColor": "#E7A235"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#B9741F"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "cl-hd",
              "x2": "1",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#A8E6C0"
                }
              ],
              [
                "stop",
                {
                  "offset": ".32",
                  "stopColor": "#5FBE88"
                }
              ],
              [
                "stop",
                {
                  "offset": ".74",
                  "stopColor": "#2F8F5E"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#1B6A47"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "cl-rb",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#F2A06F"
                }
              ],
              [
                "stop",
                {
                  "offset": ".5",
                  "stopColor": "#D9744A"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#B55230"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "cl-mt",
              "x2": "1",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFF6D8"
                }
              ],
              [
                "stop",
                {
                  "offset": ".45",
                  "stopColor": "#FFD36E"
                }
              ],
              [
                "stop",
                {
                  "offset": ".8",
                  "stopColor": "#E7A235"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#B9741F"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "cl-tb",
              "x1": "317",
              "y1": "90",
              "x2": "342",
              "y2": "150",
              "gradientUnits": "userSpaceOnUse"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#C7EAD6"
                }
              ],
              [
                "stop",
                {
                  "offset": ".45",
                  "stopColor": "#6FBF8D"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#2C7750"
                }
              ]
            ]
          ],
          [
            "radialGradient",
            {
              "id": "cl-ch",
              "cx": ".35",
              "cy": ".3",
              "r": ".8"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFF8DE"
                }
              ],
              [
                "stop",
                {
                  "offset": ".45",
                  "stopColor": "#FFD36E"
                }
              ],
              [
                "stop",
                {
                  "offset": ".85",
                  "stopColor": "#E7A235"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#B9741F"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "cl-cm",
              "x2": "1",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFFFFF"
                }
              ],
              [
                "stop",
                {
                  "offset": ".6",
                  "stopColor": "#F7EEDB"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#D9C5A2"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "cl-bt",
              "x2": "1",
              "y2": ".15"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFDE92"
                }
              ],
              [
                "stop",
                {
                  "offset": ".32",
                  "stopColor": "#F0AC4E"
                }
              ],
              [
                "stop",
                {
                  "offset": ".7",
                  "stopColor": "#C57A2B"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#8E4C1F"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "cl-ck"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFD36E"
                }
              ],
              [
                "stop",
                {
                  "offset": ".55",
                  "stopColor": "#E6A13A"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#B9741F"
                }
              ]
            ]
          ]
        ]
      ],
      [
        "ellipse",
        {
          "cx": "280",
          "cy": "106",
          "rx": "92",
          "ry": "86",
          "fill": "url(#cl-gl)"
        }
      ],
      [
        "circle",
        {
          "cx": "280",
          "cy": "106",
          "r": "64",
          "fill": "none",
          "stroke": "#FAF7F0",
          "strokeWidth": ".8",
          "opacity": ".13"
        }
      ],
      [
        "circle",
        {
          "cx": "280",
          "cy": "106",
          "r": "77",
          "fill": "none",
          "stroke": "#FAF7F0",
          "strokeWidth": ".8",
          "strokeDasharray": "1 5",
          "opacity": ".22"
        }
      ],
      [
        "path",
        {
          "d": "M0 158C52 138 98 172 166 160S264 126 368 146V180H0Z",
          "fill": "url(#cl-h1)"
        }
      ],
      [
        "path",
        {
          "d": "M0 158C52 138 98 172 166 160S264 126 368 146",
          "fill": "none",
          "stroke": "#8FD3A6",
          "strokeWidth": ".8",
          "opacity": ".28"
        }
      ],
      [
        "path",
        {
          "d": "M0 172C70 156 132 180 208 170S312 153 368 164V180H0Z",
          "fill": "url(#cl-h2)"
        }
      ],
      [
        "g",
        {
          "className": "q-art-obj"
        },
        [
          [
            "ellipse",
            {
              "cx": "276",
              "cy": "107",
              "rx": "66",
              "ry": "60",
              "fill": "url(#cl-au)",
              "className": "q-pulse q-cl-glow",
              "opacity": ".7"
            }
          ],
          [
            "g",
            {
              "fill": "none",
              "stroke": "#FDECA8"
            },
            [
              [
                "path",
                {
                  "d": "M186 104H194L200 98L206 109L214 90L221 112L227 104H250L257 96L263 110L271 86L279 120L287 100L293 104H320L327 95L333 108L340 90L347 114L354 102H366",
                  "strokeWidth": "1.4",
                  "opacity": ".18"
                }
              ],
              [
                "path",
                {
                  "className": "q-pulse q-cl-glow",
                  "d": "M186 104H194L200 98L206 109L214 90L221 112L227 104H250L257 96L263 110L271 86L279 120L287 100L293 104H320L327 95L333 108L340 90L347 114L354 102H366",
                  "strokeWidth": "6",
                  "strokeOpacity": ".22",
                  "opacity": ".22"
                }
              ],
              [
                "path",
                {
                  "className": "q-cl-ecg",
                  "d": "M186 104H194L200 98L206 109L214 90L221 112L227 104H250L257 96L263 110L271 86L279 120L287 100L293 104H320L327 95L333 108L340 90L347 114L354 102H366",
                  "pathLength": "320",
                  "strokeWidth": "2"
                }
              ]
            ]
          ],
          [
            "ellipse",
            {
              "cx": "276",
              "cy": "151",
              "rx": "35",
              "ry": "6.2",
              "fill": "#06190F",
              "opacity": ".3"
            }
          ],
          [
            "ellipse",
            {
              "cx": "330",
              "cy": "166.5",
              "rx": "15",
              "ry": "3.8",
              "fill": "#06190F",
              "opacity": ".26"
            }
          ],
          [
            "ellipse",
            {
              "cx": "219",
              "cy": "158",
              "rx": "17.5",
              "ry": "4",
              "fill": "#06190F",
              "opacity": ".3"
            }
          ],
          [
            "g",
            {
              "transform": "rotate(-6 275 110)"
            },
            [
              [
                "rect",
                {
                  "x": "244.5",
                  "y": "76",
                  "width": "62",
                  "height": "73.5",
                  "rx": "11",
                  "fill": "#B56A22",
                  "stroke": "#12301F",
                  "strokeWidth": "1.8"
                }
              ],
              [
                "path",
                {
                  "d": "M294 122H299.5V153L296.8 150.4L294 153Z",
                  "fill": "url(#cl-rb)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.4"
                }
              ],
              [
                "rect",
                {
                  "x": "243",
                  "y": "72",
                  "width": "62",
                  "height": "74",
                  "rx": "11",
                  "fill": "url(#cl-bd)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.8"
                }
              ],
              [
                "path",
                {
                  "d": "M246.2 100V83.8C246.2 79.2 249.4 76 254 76H262",
                  "fill": "none",
                  "stroke": "#FFFFFF",
                  "strokeWidth": "1.4",
                  "opacity": ".5"
                }
              ],
              [
                "rect",
                {
                  "x": "250",
                  "y": "83.2",
                  "width": "51",
                  "height": "58",
                  "rx": "6",
                  "fill": "#8A551C",
                  "opacity": ".25"
                }
              ],
              [
                "rect",
                {
                  "x": "248.5",
                  "y": "81.5",
                  "width": "51",
                  "height": "58",
                  "rx": "6",
                  "fill": "url(#cl-pp)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.5"
                }
              ],
              [
                "path",
                {
                  "d": "M251.5 89C252 85.5 254.5 84 258 83.8H266",
                  "fill": "none",
                  "stroke": "#FFFFFF",
                  "strokeWidth": "1.4",
                  "opacity": ".7"
                }
              ],
              [
                "ellipse",
                {
                  "cx": "274",
                  "cy": "108",
                  "rx": "16",
                  "ry": "12",
                  "fill": "#1B5E40",
                  "opacity": ".16"
                }
              ],
              [
                "path",
                {
                  "d": "M274 118.6C266 112.6 256 106.2 256 97.4C256 91.5 260.4 87.6 265.9 87.6C269.8 87.6 272.5 89.8 274 93C275.5 89.8 278.2 87.6 282.1 87.6C287.6 87.6 292 91.5 292 97.4C292 106.2 282 112.6 274 118.6Z",
                  "fill": "url(#cl-hd)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.6"
                }
              ],
              [
                "path",
                {
                  "d": "M260.5 97.4C261.2 93.4 264 91 267.6 90.6",
                  "fill": "none",
                  "stroke": "#D9F7E6",
                  "strokeWidth": "1.4",
                  "opacity": ".7"
                }
              ],
              [
                "path",
                {
                  "d": "M259.8 102.4H265.2L268.4 96.4L272.7 110.4L276.1 101.4L278.5 102.4H288.6",
                  "fill": "none",
                  "stroke": "#FDECA8",
                  "strokeWidth": "3.2",
                  "opacity": ".3"
                }
              ],
              [
                "path",
                {
                  "d": "M259.8 102.4H265.2L268.4 96.4L272.7 110.4L276.1 101.4L278.5 102.4H288.6",
                  "fill": "none",
                  "stroke": "#FFFFFF",
                  "strokeWidth": "1.9"
                }
              ],
              [
                "circle",
                {
                  "cx": "259.8",
                  "cy": "102.4",
                  "r": "1.1",
                  "fill": "#FFFFFF",
                  "opacity": ".9"
                }
              ],
              [
                "circle",
                {
                  "cx": "288.6",
                  "cy": "102.4",
                  "r": "1.1",
                  "fill": "#FFFFFF",
                  "opacity": ".9"
                }
              ],
              [
                "path",
                {
                  "d": "M252.5 125.2H282.5",
                  "fill": "none",
                  "stroke": "#2E5E47",
                  "strokeWidth": "1.25",
                  "opacity": ".55"
                }
              ],
              [
                "path",
                {
                  "d": "M252.5 129.3H289",
                  "fill": "none",
                  "stroke": "#2E5E47",
                  "strokeWidth": "1.05",
                  "opacity": ".38"
                }
              ],
              [
                "path",
                {
                  "d": "M252.5 133.4H277.5",
                  "fill": "none",
                  "stroke": "#2E5E47",
                  "strokeWidth": "1.05",
                  "opacity": ".3"
                }
              ],
              [
                "rect",
                {
                  "x": "285",
                  "y": "123.3",
                  "width": "9",
                  "height": "3.8",
                  "rx": "1.9",
                  "fill": "#8FD3A6",
                  "opacity": ".9"
                }
              ],
              [
                "path",
                {
                  "d": "M267 72.2V69.6Q267 66.2 270.4 66.2H279.6Q283 66.2 283 69.6V72.2Z",
                  "fill": "url(#cl-br)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.5"
                }
              ],
              [
                "rect",
                {
                  "x": "261.5",
                  "y": "70.8",
                  "width": "27",
                  "height": "10.8",
                  "rx": "4.2",
                  "fill": "url(#cl-br)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.5"
                }
              ],
              [
                "path",
                {
                  "d": "M264.8 73.3H270.5M279.5 73.3H285.2",
                  "fill": "none",
                  "stroke": "#FFF6D6",
                  "strokeWidth": "1.2",
                  "opacity": ".7"
                }
              ],
              [
                "circle",
                {
                  "cx": "275",
                  "cy": "76",
                  "r": "2.1",
                  "fill": "#8A551C",
                  "stroke": "#12301F",
                  "strokeWidth": "1.1"
                }
              ],
              [
                "circle",
                {
                  "cx": "274.3",
                  "cy": "75.3",
                  "r": ".6",
                  "fill": "#FFE9A6",
                  "opacity": ".85"
                }
              ]
            ]
          ],
          [
            "ellipse",
            {
              "cx": "307.5",
              "cy": "48.5",
              "rx": "4.4",
              "ry": "2.9",
              "transform": "rotate(-25 307.5 48.5)",
              "fill": "url(#cl-cm)",
              "stroke": "#12301F",
              "strokeWidth": "1.3"
            }
          ],
          [
            "ellipse",
            {
              "cx": "331",
              "cy": "49.5",
              "rx": "4.4",
              "ry": "2.9",
              "transform": "rotate(25 331 49.5)",
              "fill": "url(#cl-cm)",
              "stroke": "#12301F",
              "strokeWidth": "1.3"
            }
          ],
          [
            "g",
            {
              "fill": "none"
            },
            [
              [
                "path",
                {
                  "d": "M308.5 51.5C314.5 60 316.3 71 316.5 82",
                  "stroke": "#12301F",
                  "strokeWidth": "4.8"
                }
              ],
              [
                "path",
                {
                  "d": "M308.5 51.5C314.5 60 316.3 71 316.5 82",
                  "stroke": "url(#cl-mt)",
                  "strokeWidth": "2.4"
                }
              ],
              [
                "path",
                {
                  "d": "M331 52.5C324 61 319.5 71 317.3 82",
                  "stroke": "#12301F",
                  "strokeWidth": "4.8"
                }
              ],
              [
                "path",
                {
                  "d": "M331 52.5C324 61 319.5 71 317.3 82",
                  "stroke": "url(#cl-mt)",
                  "strokeWidth": "2.4"
                }
              ]
            ]
          ],
          [
            "ellipse",
            {
              "cx": "317",
              "cy": "83",
              "rx": "5",
              "ry": "3.1",
              "fill": "url(#cl-mt)",
              "stroke": "#12301F",
              "strokeWidth": "1.3"
            }
          ],
          [
            "g",
            {
              "fill": "none"
            },
            [
              [
                "path",
                {
                  "d": "M317 85C321 95 338 92 348 104C357 115 355 134 342 145C337 149 331 151 327 152",
                  "stroke": "#12301F",
                  "strokeWidth": "9.2"
                }
              ],
              [
                "path",
                {
                  "d": "M317 85C321 95 338 92 348 104C357 115 355 134 342 145C337 149 331 151 327 152",
                  "stroke": "url(#cl-tb)",
                  "strokeWidth": "5.8"
                }
              ],
              [
                "path",
                {
                  "d": "M321.5 89.5C327 94.5 336 95.5 343.5 101.5",
                  "stroke": "#D6F2DF",
                  "strokeWidth": "1.1",
                  "opacity": ".5"
                }
              ]
            ]
          ],
          [
            "path",
            {
              "d": "M338.5 142.2L344.4 138.2L347.2 141.6L341.3 145.6Z",
              "fill": "url(#cl-mt)",
              "stroke": "#12301F",
              "strokeWidth": "1.3"
            }
          ],
          [
            "circle",
            {
              "cx": "330",
              "cy": "154",
              "r": "11.5",
              "fill": "url(#cl-ch)",
              "stroke": "#12301F",
              "strokeWidth": "1.7"
            }
          ],
          [
            "circle",
            {
              "cx": "330",
              "cy": "154",
              "r": "7.6",
              "fill": "none",
              "stroke": "#12301F",
              "strokeWidth": "1.1",
              "opacity": ".5"
            }
          ],
          [
            "circle",
            {
              "cx": "330",
              "cy": "154",
              "r": "3.2",
              "fill": "#FBF6EA",
              "stroke": "#12301F",
              "strokeWidth": "1"
            }
          ],
          [
            "path",
            {
              "d": "M321.8 150.2A9.2 9.2 0 0 1 328.2 145.4",
              "fill": "none",
              "stroke": "#FFFFFF",
              "strokeWidth": "1.5",
              "opacity": ".75"
            }
          ],
          [
            "path",
            {
              "d": "M209 151C207 141 205 134 202 127",
              "fill": "none",
              "stroke": "#2E7A52",
              "strokeWidth": "1.6"
            }
          ],
          [
            "path",
            {
              "d": "M208 131C198 129 191 122 192 113C202 114 207 121 208 131Z",
              "fill": "url(#cl-la)",
              "stroke": "#12301F",
              "strokeWidth": "1.2"
            }
          ],
          [
            "path",
            {
              "d": "M206 128Q200 121 194 116",
              "fill": "none",
              "stroke": "#D6F2DF",
              "strokeWidth": ".9",
              "opacity": ".75"
            }
          ],
          [
            "rect",
            {
              "x": "213.5",
              "y": "112",
              "width": "11",
              "height": "12",
              "rx": "2",
              "fill": "url(#cl-bt)",
              "stroke": "#12301F",
              "strokeWidth": "1.6"
            }
          ],
          [
            "path",
            {
              "d": "M214 123H224C224 127 231 130 231 139V151C231 154.5 228.5 157 225 157H213C209.5 157 207 154.5 207 151V139C207 130 214 127 214 123Z",
              "fill": "url(#cl-bt)",
              "stroke": "#12301F",
              "strokeWidth": "1.7"
            }
          ],
          [
            "rect",
            {
              "x": "211",
              "y": "114",
              "width": "16",
              "height": "4.5",
              "rx": "2.2",
              "fill": "url(#cl-mt)",
              "stroke": "#12301F",
              "strokeWidth": "1.3"
            }
          ],
          [
            "rect",
            {
              "x": "212.5",
              "y": "106",
              "width": "13",
              "height": "8.5",
              "rx": "2.8",
              "fill": "url(#cl-ck)",
              "stroke": "#12301F",
              "strokeWidth": "1.5"
            }
          ],
          [
            "path",
            {
              "d": "M215.5 108.4H222",
              "fill": "none",
              "stroke": "#FFFFFF",
              "strokeWidth": "1.1",
              "opacity": ".5"
            }
          ],
          [
            "path",
            {
              "d": "M210.5 134C209 140 209 147 211 152",
              "fill": "none",
              "stroke": "#FFFFFF",
              "strokeWidth": "2.1",
              "opacity": ".55"
            }
          ],
          [
            "rect",
            {
              "x": "211",
              "y": "132",
              "width": "16.5",
              "height": "15.5",
              "rx": "2.8",
              "fill": "url(#cl-pp)",
              "stroke": "#12301F",
              "strokeWidth": "1.1"
            }
          ],
          [
            "path",
            {
              "d": "M214 136.2H224.5M214 139.2H222",
              "fill": "none",
              "stroke": "#2A5B42",
              "strokeWidth": ".9",
              "opacity": ".65"
            }
          ],
          [
            "path",
            {
              "d": "M216 146.2C215.5 143.2 217.4 140.7 221.4 140.4C221.9 143.8 219.8 146.3 216 146.2Z",
              "fill": "url(#cl-hd)",
              "stroke": "#1B5E40",
              "strokeWidth": ".6"
            }
          ],
          [
            "path",
            {
              "d": "M217 145.2L220.2 141.5",
              "fill": "none",
              "stroke": "#D6F2DF",
              "strokeWidth": ".7",
              "opacity": ".8"
            }
          ],
          [
            "ellipse",
            {
              "cx": "259",
              "cy": "167.5",
              "rx": "13",
              "ry": "2.8",
              "fill": "#06190F",
              "opacity": ".28"
            }
          ],
          [
            "g",
            {
              "transform": "rotate(-14 259 164.5)"
            },
            [
              [
                "rect",
                {
                  "x": "247.5",
                  "y": "159.5",
                  "width": "23",
                  "height": "10",
                  "rx": "5",
                  "fill": "url(#cl-cm)"
                }
              ],
              [
                "path",
                {
                  "d": "M259 159.5H265.5A5 5 0 0 1 270.5 164.5A5 5 0 0 1 265.5 169.5H259Z",
                  "fill": "url(#cl-hd)"
                }
              ],
              [
                "rect",
                {
                  "x": "247.5",
                  "y": "159.5",
                  "width": "23",
                  "height": "10",
                  "rx": "5",
                  "fill": "none",
                  "stroke": "#12301F",
                  "strokeWidth": "1.6"
                }
              ],
              [
                "path",
                {
                  "d": "M259 160V169",
                  "fill": "none",
                  "stroke": "#12301F",
                  "strokeWidth": "1.1",
                  "opacity": ".5"
                }
              ],
              [
                "path",
                {
                  "d": "M252 162.2H256",
                  "fill": "none",
                  "stroke": "#FFFFFF",
                  "strokeWidth": "1.3",
                  "opacity": ".75"
                }
              ]
            ]
          ],
          [
            "g",
            {
              "fill": "#FDECA8"
            },
            [
              [
                "path",
                {
                  "className": "q-twinkle q-tw-d1",
                  "transform": "translate(224 61) scale(.8)",
                  "d": "M0 -7Q1.1 -1.1 7 0Q1.1 1.1 0 7Q-1.1 1.1 -7 0Q-1.1 -1.1 0 -7Z"
                }
              ],
              [
                "path",
                {
                  "className": "q-twinkle q-tw-d2",
                  "transform": "translate(355 43) scale(.95)",
                  "d": "M0 -7Q1.1 -1.1 7 0Q1.1 1.1 0 7Q-1.1 1.1 -7 0Q-1.1 -1.1 0 -7Z"
                }
              ],
              [
                "path",
                {
                  "className": "q-twinkle q-tw-d3",
                  "transform": "translate(306 35) scale(.58)",
                  "d": "M0 -7Q1.1 -1.1 7 0Q1.1 1.1 0 7Q-1.1 1.1 -7 0Q-1.1 -1.1 0 -7Z"
                }
              ]
            ]
          ]
        ]
      ]
    ]
  ],
  "salon": [
    "svg",
    {
      "className": "q-art-bg",
      "viewBox": "0 0 368 180",
      "preserveAspectRatio": "xMaxYMax slice",
      "shapeRendering": "geometricPrecision",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "defs",
        {},
        [
          [
            "radialGradient",
            {
              "id": "sl-gl"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FDECA8",
                  "stopOpacity": ".34"
                }
              ],
              [
                "stop",
                {
                  "offset": ".55",
                  "stopColor": "#FDECA8",
                  "stopOpacity": ".12"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#FDECA8",
                  "stopOpacity": "0"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "sl-h1",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#4AA873",
                  "stopOpacity": ".42"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#3C9563",
                  "stopOpacity": ".16"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "sl-h2",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#155034",
                  "stopOpacity": ".75"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#0C3120",
                  "stopOpacity": ".75"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "sl-la",
              "x2": "1",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#8FD3A6"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#3F9466"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "sl-lb",
              "x2": "1",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#6FBF8D"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#2C7750"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "sl-mt",
              "x2": "1",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFF0C2"
                }
              ],
              [
                "stop",
                {
                  "offset": ".4",
                  "stopColor": "#FFD36E"
                }
              ],
              [
                "stop",
                {
                  "offset": ".8",
                  "stopColor": "#E9A63B"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#C77726"
                }
              ]
            ]
          ],
          [
            "radialGradient",
            {
              "id": "sl-gb",
              "cx": ".35",
              "cy": ".3",
              "r": ".8"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFF6D2"
                }
              ],
              [
                "stop",
                {
                  "offset": ".4",
                  "stopColor": "#FFD36E"
                }
              ],
              [
                "stop",
                {
                  "offset": ".82",
                  "stopColor": "#F2B441"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#D88A1F"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "sl-sa",
              "x2": "1",
              "y2": ".4"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFFFFF"
                }
              ],
              [
                "stop",
                {
                  "offset": ".38",
                  "stopColor": "#F8F3E8"
                }
              ],
              [
                "stop",
                {
                  "offset": ".78",
                  "stopColor": "#D8D0C2"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#B0A696"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "sl-sb",
              "x2": "1",
              "y2": ".4"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#E6DED0"
                }
              ],
              [
                "stop",
                {
                  "offset": ".5",
                  "stopColor": "#BFB6A6"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#8F8779"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "sl-gt"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFFFFF",
                  "stopOpacity": "0"
                }
              ],
              [
                "stop",
                {
                  "offset": ".5",
                  "stopColor": "#FFFFFF",
                  "stopOpacity": ".9"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#FFFFFF",
                  "stopOpacity": "0"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "sl-wd"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFDC92"
                }
              ],
              [
                "stop",
                {
                  "offset": ".45",
                  "stopColor": "#E9A64A"
                }
              ],
              [
                "stop",
                {
                  "offset": ".85",
                  "stopColor": "#C3772A"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#A65E20"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "sl-gs",
              "x2": "1",
              "y2": ".25"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFFFFF"
                }
              ],
              [
                "stop",
                {
                  "offset": ".3",
                  "stopColor": "#EAF7F0"
                }
              ],
              [
                "stop",
                {
                  "offset": ".65",
                  "stopColor": "#BFE3D0"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#8FC8AE"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "sl-ex",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFDF8C"
                }
              ],
              [
                "stop",
                {
                  "offset": ".5",
                  "stopColor": "#F5AE4B"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#D9744A"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "sl-rb",
              "x2": "1",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#F2A06F"
                }
              ],
              [
                "stop",
                {
                  "offset": ".5",
                  "stopColor": "#D9744A"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#B55230"
                }
              ]
            ]
          ],
          [
            "clipPath",
            {
              "id": "sl-bc"
            },
            [
              [
                "path",
                {
                  "d": "M-13 -54C-16.8 -46.5 -18.6 -35 -17.4 -24C-16.2 -13 -12.2 -4.2 -6.8 1.6L2.8 -0.8C-2.2 -9.8 -6.2 -24.5 -9.2 -38.5C-10.6 -45 -11.9 -50 -13 -54Z"
                }
              ]
            ]
          ],
          [
            "clipPath",
            {
              "id": "sl-fc"
            },
            [
              [
                "path",
                {
                  "d": "M338 115H354C359 124 362 136 360 148C359 156 354 160 346 160C338 160 333 156 332 148C330 136 333 124 338 115Z"
                }
              ]
            ]
          ]
        ]
      ],
      [
        "ellipse",
        {
          "cx": "282",
          "cy": "104",
          "rx": "92",
          "ry": "86",
          "fill": "url(#sl-gl)"
        }
      ],
      [
        "circle",
        {
          "cx": "282",
          "cy": "104",
          "r": "64",
          "fill": "none",
          "stroke": "#FAF7F0",
          "strokeWidth": ".8",
          "opacity": ".13"
        }
      ],
      [
        "circle",
        {
          "cx": "282",
          "cy": "104",
          "r": "77",
          "fill": "none",
          "stroke": "#FAF7F0",
          "strokeWidth": ".8",
          "strokeDasharray": "1 5",
          "opacity": ".22"
        }
      ],
      [
        "path",
        {
          "d": "M0 158C52 138 98 172 166 160S264 126 368 146V180H0Z",
          "fill": "url(#sl-h1)"
        }
      ],
      [
        "path",
        {
          "d": "M0 158C52 138 98 172 166 160S264 126 368 146",
          "fill": "none",
          "stroke": "#8FD3A6",
          "strokeWidth": ".8",
          "opacity": ".28"
        }
      ],
      [
        "path",
        {
          "d": "M0 172C70 156 132 180 208 170S312 153 368 164V180H0Z",
          "fill": "url(#sl-h2)"
        }
      ],
      [
        "g",
        {
          "className": "q-art-obj"
        },
        [
          [
            "path",
            {
              "d": "M254 152C247 139 238 122 227 108",
              "fill": "none",
              "stroke": "#2E7A52",
              "strokeWidth": "1.8"
            }
          ],
          [
            "path",
            {
              "d": "M236 126C226 129 213 121 210 109C222 108 233 115 236 126Z",
              "fill": "url(#sl-la)",
              "stroke": "#12301F",
              "strokeWidth": "1.3"
            }
          ],
          [
            "path",
            {
              "d": "M234 124Q223 117 213 112",
              "fill": "none",
              "stroke": "#D6F2DF",
              "strokeWidth": "1",
              "opacity": ".75"
            }
          ],
          [
            "path",
            {
              "d": "M244 142C234 146 219 140 214 130C226 127 238 132 244 142Z",
              "fill": "url(#sl-lb)",
              "stroke": "#12301F",
              "strokeWidth": "1.3"
            }
          ],
          [
            "path",
            {
              "d": "M241 140Q227 135 218 131",
              "fill": "none",
              "stroke": "#D6F2DF",
              "strokeWidth": "1",
              "opacity": ".75"
            }
          ],
          [
            "path",
            {
              "d": "M353 160C356 140 360 117 365 95",
              "fill": "none",
              "stroke": "#2E7A52",
              "strokeWidth": "1.8"
            }
          ],
          [
            "path",
            {
              "d": "M357 121C351 112 354 100 366 95C368 106 365 117 357 121Z",
              "fill": "url(#sl-la)",
              "stroke": "#12301F",
              "strokeWidth": "1.3"
            }
          ],
          [
            "path",
            {
              "d": "M358 119Q360 107 365 98",
              "fill": "none",
              "stroke": "#D6F2DF",
              "strokeWidth": ".9",
              "opacity": ".75"
            }
          ],
          [
            "path",
            {
              "d": "M352 137C358 128 364 127 367 130C366 140 359 146 352 137Z",
              "fill": "url(#sl-lb)",
              "stroke": "#12301F",
              "strokeWidth": "1.2"
            }
          ],
          [
            "path",
            {
              "d": "M340 121C336 112 327 108 318 111C322 119 331 124 340 121Z",
              "fill": "url(#sl-lb)",
              "stroke": "#12301F",
              "strokeWidth": "1.2"
            }
          ],
          [
            "path",
            {
              "d": "M338 119Q329 113 321 112",
              "fill": "none",
              "stroke": "#D6F2DF",
              "strokeWidth": ".9",
              "opacity": ".7"
            }
          ],
          [
            "ellipse",
            {
              "cx": "262",
              "cy": "158.5",
              "rx": "45",
              "ry": "7.5",
              "fill": "#06190F",
              "opacity": ".28"
            }
          ],
          [
            "ellipse",
            {
              "cx": "346",
              "cy": "162.5",
              "rx": "21",
              "ry": "4.5",
              "fill": "#06190F",
              "opacity": ".3"
            }
          ],
          [
            "ellipse",
            {
              "cx": "218",
              "cy": "168",
              "rx": "27",
              "ry": "3.6",
              "fill": "#06190F",
              "opacity": ".24"
            }
          ],
          [
            "g",
            {
              "transform": "translate(276 112) rotate(32)"
            },
            [
              [
                "ellipse",
                {
                  "cx": "19",
                  "cy": "29",
                  "rx": "8.6",
                  "ry": "11",
                  "transform": "rotate(8 19 29)",
                  "fill": "none",
                  "stroke": "#12301F",
                  "strokeWidth": "6.2"
                }
              ],
              [
                "ellipse",
                {
                  "cx": "19",
                  "cy": "29",
                  "rx": "8.6",
                  "ry": "11",
                  "transform": "rotate(8 19 29)",
                  "fill": "none",
                  "stroke": "url(#sl-mt)",
                  "strokeWidth": "3"
                }
              ],
              [
                "path",
                {
                  "d": "M2.4 2.8C8.5 8.5 17.5 12.5 19 18",
                  "fill": "none",
                  "stroke": "#12301F",
                  "strokeWidth": "6.2"
                }
              ],
              [
                "path",
                {
                  "d": "M2.4 2.8C8.5 8.5 17.5 12.5 19 18",
                  "fill": "none",
                  "stroke": "url(#sl-mt)",
                  "strokeWidth": "3"
                }
              ],
              [
                "path",
                {
                  "d": "M11 -57C14.6 -50 17.4 -39 16.8 -28C16.3 -18 13.8 -8.5 9.2 -1.6L-1.6 -3.4C1.8 -17 5.6 -36 11 -57Z",
                  "fill": "url(#sl-sb)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.7"
                }
              ],
              [
                "path",
                {
                  "d": "M11.8 -51.5C14.2 -43.5 15.6 -34.5 15.2 -27C14.8 -19 12.8 -11 9.8 -5.2",
                  "fill": "none",
                  "stroke": "#FFFFFF",
                  "strokeWidth": "1.15",
                  "opacity": ".5"
                }
              ],
              [
                "path",
                {
                  "d": "M9.7 -50C11.4 -39.5 11.6 -26.5 9.8 -13.5",
                  "fill": "none",
                  "stroke": "#FFFFFF",
                  "strokeWidth": ".9",
                  "opacity": ".35"
                }
              ],
              [
                "ellipse",
                {
                  "cx": "-16",
                  "cy": "37",
                  "rx": "10",
                  "ry": "12.5",
                  "transform": "rotate(-8 -16 37)",
                  "fill": "none",
                  "stroke": "#12301F",
                  "strokeWidth": "6.2"
                }
              ],
              [
                "ellipse",
                {
                  "cx": "-16",
                  "cy": "37",
                  "rx": "10",
                  "ry": "12.5",
                  "transform": "rotate(-8 -16 37)",
                  "fill": "none",
                  "stroke": "url(#sl-mt)",
                  "strokeWidth": "3"
                }
              ],
              [
                "path",
                {
                  "d": "M-2.8 3C-9 10 -16 16 -16 24",
                  "fill": "none",
                  "stroke": "#12301F",
                  "strokeWidth": "6.2"
                }
              ],
              [
                "path",
                {
                  "d": "M-2.8 3C-9 10 -16 16 -16 24",
                  "fill": "none",
                  "stroke": "url(#sl-mt)",
                  "strokeWidth": "3"
                }
              ],
              [
                "path",
                {
                  "d": "M-10.3 12.8C-5.8 13.6 -3.2 17.4 -4.2 22",
                  "fill": "none",
                  "stroke": "#12301F",
                  "strokeWidth": "4.6"
                }
              ],
              [
                "path",
                {
                  "d": "M-10.3 12.8C-5.8 13.6 -3.2 17.4 -4.2 22",
                  "fill": "none",
                  "stroke": "url(#sl-mt)",
                  "strokeWidth": "2.2"
                }
              ],
              [
                "path",
                {
                  "d": "M-13 -54C-16.8 -46.5 -18.6 -35 -17.4 -24C-16.2 -13 -12.2 -4.2 -6.8 1.6L2.8 -0.8C-2.2 -9.8 -6.2 -24.5 -9.2 -38.5C-10.6 -45 -11.9 -50 -13 -54Z",
                  "fill": "url(#sl-sa)"
                }
              ],
              [
                "g",
                {
                  "clipPath": "url(#sl-bc)"
                },
                [
                  [
                    "path",
                    {
                      "className": "q-shimmer q-sl-blade",
                      "d": "M-3 -58H3V6H-3Z",
                      "fill": "url(#sl-gt)"
                    }
                  ]
                ]
              ],
              [
                "path",
                {
                  "d": "M-13.1 -50.5C-14.7 -40 -15.1 -28.5 -13.1 -17.5C-12 -11.8 -10.2 -6.7 -7.8 -2.8",
                  "fill": "none",
                  "stroke": "#FFFFFF",
                  "strokeWidth": "1.1",
                  "opacity": ".65"
                }
              ],
              [
                "path",
                {
                  "d": "M-16.3 -41C-17 -34 -16.6 -26 -15.3 -19",
                  "fill": "none",
                  "stroke": "#FFFFFF",
                  "strokeWidth": "1.35",
                  "opacity": ".55"
                }
              ],
              [
                "path",
                {
                  "d": "M1.2 -2.2C-3.4 -11 -7 -25 -9.6 -38",
                  "fill": "none",
                  "stroke": "#6F675C",
                  "strokeWidth": ".8",
                  "opacity": ".35"
                }
              ],
              [
                "path",
                {
                  "d": "M-13 -54C-16.8 -46.5 -18.6 -35 -17.4 -24C-16.2 -13 -12.2 -4.2 -6.8 1.6L2.8 -0.8C-2.2 -9.8 -6.2 -24.5 -9.2 -38.5C-10.6 -45 -11.9 -50 -13 -54Z",
                  "fill": "none",
                  "stroke": "#12301F",
                  "strokeWidth": "1.7"
                }
              ],
              [
                "circle",
                {
                  "cx": "0",
                  "cy": "0",
                  "r": "5.4",
                  "fill": "url(#sl-sb)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.5"
                }
              ],
              [
                "circle",
                {
                  "cx": "0",
                  "cy": "0",
                  "r": "3.9",
                  "fill": "url(#sl-gb)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.3"
                }
              ],
              [
                "circle",
                {
                  "cx": "0",
                  "cy": "0",
                  "r": "2.1",
                  "fill": "none",
                  "stroke": "#8A551C",
                  "strokeWidth": ".8",
                  "opacity": ".65"
                }
              ],
              [
                "path",
                {
                  "d": "M-2.4 -1.6L2.4 1.6",
                  "fill": "none",
                  "stroke": "#5E3A14",
                  "strokeWidth": "1.25"
                }
              ],
              [
                "circle",
                {
                  "cx": "-1.2",
                  "cy": "-1.5",
                  "r": ".8",
                  "fill": "#FFFFFF",
                  "opacity": ".7"
                }
              ]
            ]
          ],
          [
            "g",
            {},
            [
              [
                "path",
                {
                  "d": "M338 115H354C359 124 362 136 360 148C359 156 354 160 346 160C338 160 333 156 332 148C330 136 333 124 338 115Z",
                  "fill": "url(#sl-gs)"
                }
              ],
              [
                "g",
                {
                  "clipPath": "url(#sl-fc)"
                },
                [
                  [
                    "path",
                    {
                      "d": "M331 133C339 138 352 138 361 132V162H331Z",
                      "fill": "url(#sl-ex)",
                      "opacity": ".8"
                    }
                  ],
                  [
                    "path",
                    {
                      "d": "M333 134C341 138 351 138 359 133",
                      "fill": "none",
                      "stroke": "#FFF0C4",
                      "strokeWidth": "1.2",
                      "opacity": ".65"
                    }
                  ],
                  [
                    "path",
                    {
                      "d": "M352 113C360 128 362 146 352 159H364V113Z",
                      "fill": "#1B4A35",
                      "opacity": ".14"
                    }
                  ],
                  [
                    "path",
                    {
                      "d": "M338 126C334 135 335 146 340 153",
                      "fill": "none",
                      "stroke": "#FFFFFF",
                      "strokeWidth": "2.6",
                      "opacity": ".75"
                    }
                  ],
                  [
                    "path",
                    {
                      "d": "M355 128C358 134 358 142 357 147",
                      "fill": "none",
                      "stroke": "#FFFFFF",
                      "strokeWidth": "1.5",
                      "opacity": ".5"
                    }
                  ],
                  [
                    "path",
                    {
                      "d": "M341 120C338 126 337 132 337 138",
                      "fill": "none",
                      "stroke": "#FFFFFF",
                      "strokeWidth": "1.2",
                      "opacity": ".4"
                    }
                  ]
                ]
              ],
              [
                "path",
                {
                  "d": "M338 115H354C359 124 362 136 360 148C359 156 354 160 346 160C338 160 333 156 332 148C330 136 333 124 338 115Z",
                  "fill": "none",
                  "stroke": "#12301F",
                  "strokeWidth": "1.8"
                }
              ],
              [
                "rect",
                {
                  "x": "339.5",
                  "y": "102.5",
                  "width": "13",
                  "height": "13",
                  "rx": "3",
                  "fill": "url(#sl-mt)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.5"
                }
              ],
              [
                "rect",
                {
                  "x": "342",
                  "y": "96",
                  "width": "8",
                  "height": "8",
                  "rx": "2",
                  "fill": "url(#sl-mt)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.4"
                }
              ],
              [
                "ellipse",
                {
                  "cx": "346",
                  "cy": "95.5",
                  "rx": "5.4",
                  "ry": "2.8",
                  "fill": "url(#sl-gb)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.4"
                }
              ],
              [
                "circle",
                {
                  "cx": "349",
                  "cy": "94.6",
                  "r": ".9",
                  "fill": "#12301F",
                  "opacity": ".55"
                }
              ],
              [
                "rect",
                {
                  "x": "337.5",
                  "y": "110",
                  "width": "17",
                  "height": "5",
                  "rx": "2.2",
                  "fill": "url(#sl-rb)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.2"
                }
              ],
              [
                "path",
                {
                  "d": "M341.5 115C338 121 334 128 332 136",
                  "fill": "none",
                  "stroke": "#12301F",
                  "strokeWidth": "4.6"
                }
              ],
              [
                "path",
                {
                  "d": "M341.5 115C338 121 334 128 332 136",
                  "fill": "none",
                  "stroke": "url(#sl-rb)",
                  "strokeWidth": "2.4"
                }
              ],
              [
                "path",
                {
                  "d": "M350 115C354 121 358 126 360 133",
                  "fill": "none",
                  "stroke": "#12301F",
                  "strokeWidth": "4.6"
                }
              ],
              [
                "path",
                {
                  "d": "M350 115C354 121 358 126 360 133",
                  "fill": "none",
                  "stroke": "url(#sl-rb)",
                  "strokeWidth": "2.4"
                }
              ],
              [
                "path",
                {
                  "d": "M341 113.5C334 104 326 106 326 113C327 119 336 118 341 114.5Z",
                  "fill": "url(#sl-rb)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.3"
                }
              ],
              [
                "path",
                {
                  "d": "M351 113.5C358 104 366 106 366 113C365 119 356 118 351 114.5Z",
                  "fill": "url(#sl-rb)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.3"
                }
              ],
              [
                "path",
                {
                  "d": "M331 112C333 110.5 336 111 338 112.5M358 112C356 110.5 353 111 352 112.5",
                  "fill": "none",
                  "stroke": "#8F3F22",
                  "strokeWidth": ".9",
                  "opacity": ".5"
                }
              ],
              [
                "circle",
                {
                  "cx": "346",
                  "cy": "114",
                  "r": "3.3",
                  "fill": "url(#sl-gb)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.3"
                }
              ]
            ]
          ],
          [
            "g",
            {
              "transform": "translate(216 161) rotate(-5)"
            },
            [
              [
                "rect",
                {
                  "x": "-24",
                  "y": "-6.5",
                  "width": "48",
                  "height": "8.5",
                  "rx": "4",
                  "fill": "url(#sl-wd)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.7"
                }
              ],
              [
                "path",
                {
                  "d": "M-19 -4.3H18",
                  "fill": "none",
                  "stroke": "#FFF3D6",
                  "strokeWidth": "1.2",
                  "opacity": ".6"
                }
              ],
              [
                "path",
                {
                  "d": "M-15 -1C-6 -2.2 7 -2.2 15 -0.8",
                  "fill": "none",
                  "stroke": "#B96D24",
                  "strokeWidth": ".9",
                  "opacity": ".45"
                }
              ],
              [
                "path",
                {
                  "d": "M-21 1.5V9.2M-16.8 1.5V9.2M-12.6 1.5V9.2M-8.4 1.5V9.2M-4.2 1.5V9.2M0 1.5V9.2M4.2 1.5V9.2M8.4 1.5V9.2M12.6 1.5V9.2M16.8 1.5V9.2M21 1.5V9.2",
                  "fill": "none",
                  "stroke": "#12301F",
                  "strokeWidth": "3.4"
                }
              ],
              [
                "path",
                {
                  "d": "M-21 1.5V9.2M-16.8 1.5V9.2M-12.6 1.5V9.2M-8.4 1.5V9.2M-4.2 1.5V9.2M0 1.5V9.2M4.2 1.5V9.2M8.4 1.5V9.2M12.6 1.5V9.2M16.8 1.5V9.2M21 1.5V9.2",
                  "fill": "none",
                  "stroke": "#F0B25C",
                  "strokeWidth": "1.8"
                }
              ]
            ]
          ],
          [
            "g",
            {
              "fill": "#FDECA8"
            },
            [
              [
                "circle",
                {
                  "className": "q-sl-mist q-sl-mist--1",
                  "cx": "353",
                  "cy": "89",
                  "r": "2.6"
                }
              ],
              [
                "circle",
                {
                  "className": "q-sl-mist q-sl-mist--2",
                  "cx": "359",
                  "cy": "82",
                  "r": "2"
                }
              ],
              [
                "circle",
                {
                  "className": "q-sl-mist q-sl-mist--3",
                  "cx": "356",
                  "cy": "74",
                  "r": "1.5"
                }
              ],
              [
                "circle",
                {
                  "className": "q-sl-mist q-sl-mist--4",
                  "cx": "364",
                  "cy": "67",
                  "r": "1.3"
                }
              ]
            ]
          ],
          [
            "g",
            {
              "fill": "#FDECA8"
            },
            [
              [
                "path",
                {
                  "className": "q-twinkle q-tw-d1",
                  "transform": "translate(230 66) scale(.8)",
                  "d": "M0 -7Q1.1 -1.1 7 0Q1.1 1.1 0 7Q-1.1 1.1 -7 0Q-1.1 -1.1 0 -7Z"
                }
              ],
              [
                "path",
                {
                  "className": "q-twinkle q-tw-d2",
                  "transform": "translate(340 50) scale(.9)",
                  "d": "M0 -7Q1.1 -1.1 7 0Q1.1 1.1 0 7Q-1.1 1.1 -7 0Q-1.1 -1.1 0 -7Z"
                }
              ],
              [
                "path",
                {
                  "className": "q-twinkle q-tw-d3",
                  "transform": "translate(203 132) scale(.55)",
                  "d": "M0 -7Q1.1 -1.1 7 0Q1.1 1.1 0 7Q-1.1 1.1 -7 0Q-1.1 -1.1 0 -7Z"
                }
              ]
            ]
          ]
        ]
      ]
    ]
  ],
  "office": [
    "svg",
    {
      "className": "q-art-bg",
      "viewBox": "0 0 368 180",
      "preserveAspectRatio": "xMaxYMax slice",
      "shapeRendering": "geometricPrecision",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "defs",
        {},
        [
          [
            "radialGradient",
            {
              "id": "of-gl"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FDECA8",
                  "stopOpacity": ".34"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.55",
                  "stopColor": "#FDECA8",
                  "stopOpacity": ".12"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#FDECA8",
                  "stopOpacity": "0"
                }
              ]
            ]
          ],
          [
            "radialGradient",
            {
              "id": "of-lg"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFF2B8",
                  "stopOpacity": ".58"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.55",
                  "stopColor": "#FFD36E",
                  "stopOpacity": ".22"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#FFD36E",
                  "stopOpacity": "0"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "of-cn",
              "x1": "0",
              "y1": "86",
              "x2": "0",
              "y2": "164",
              "gradientUnits": "userSpaceOnUse"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFE08A",
                  "stopOpacity": ".48"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.55",
                  "stopColor": "#FFD36E",
                  "stopOpacity": ".16"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#F2B441",
                  "stopOpacity": "0"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "of-h1",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#4AA873",
                  "stopOpacity": ".42"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#3C9563",
                  "stopOpacity": ".16"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "of-h2",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#155034",
                  "stopOpacity": ".75"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#0C3120",
                  "stopOpacity": ".75"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "of-la",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#8FD3A6"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#3F9466"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "of-lb",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#6FBF8D"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#2C7750"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "of-lp",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFF2BE"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.34",
                  "stopColor": "#FFD36E"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.68",
                  "stopColor": "#F0A23C"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#C5662D"
                }
              ]
            ]
          ],
          [
            "radialGradient",
            {
              "id": "of-br",
              "cx": ".36",
              "cy": ".26",
              "r": ".85"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFF6CE"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.22",
                  "stopColor": "#FFD36E"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.5",
                  "stopColor": "#F0A93B"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.78",
                  "stopColor": "#C87A25"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#9B551A"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "of-go"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFE9A6"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.42",
                  "stopColor": "#FFD36E"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.8",
                  "stopColor": "#F2B441"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#D88A1F"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "of-bt",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFFDF7"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.55",
                  "stopColor": "#F4E9D4"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#D6C29D"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "of-bs",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#D2BE97"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#A88D64"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "of-pg"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFFFFF"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.5",
                  "stopColor": "#F8F0DC"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#D2BE97"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "of-pp",
              "x2": ".6",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFFDF7"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.55",
                  "stopColor": "#F7EEDB"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#E1D0B0"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "of-mn"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#E4F4E9"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.55",
                  "stopColor": "#BFE0CE"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#9CC9B1"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "of-tb",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#D9EEE1"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#AFD3BE"
                }
              ]
            ]
          ],
          [
            "clipPath",
            {
              "id": "of-bc"
            },
            [
              [
                "path",
                {
                  "d": "M247 153C247 131 261 114 282 113C303 114 317 131 317 153Z"
                }
              ]
            ]
          ]
        ]
      ],
      [
        "ellipse",
        {
          "cx": "288",
          "cy": "106",
          "rx": "92",
          "ry": "86",
          "fill": "url(#of-gl)"
        }
      ],
      [
        "circle",
        {
          "cx": "288",
          "cy": "104",
          "r": "64",
          "fill": "none",
          "stroke": "#FAF7F0",
          "strokeWidth": "0.8",
          "opacity": ".13"
        }
      ],
      [
        "circle",
        {
          "cx": "288",
          "cy": "104",
          "r": "77",
          "fill": "none",
          "stroke": "#FAF7F0",
          "strokeWidth": "0.8",
          "strokeDasharray": "1 5",
          "opacity": ".22"
        }
      ],
      [
        "path",
        {
          "d": "M0 158C52 138 98 172 166 160S264 126 368 146V180H0Z",
          "fill": "url(#of-h1)"
        }
      ],
      [
        "path",
        {
          "d": "M0 158C52 138 98 172 166 160S264 126 368 146",
          "fill": "none",
          "stroke": "#8FD3A6",
          "strokeWidth": "0.8",
          "opacity": ".28"
        }
      ],
      [
        "path",
        {
          "d": "M0 172C70 156 132 180 208 170S312 153 368 164V180H0Z",
          "fill": "url(#of-h2)"
        }
      ],
      [
        "g",
        {
          "className": "q-art-obj"
        },
        [
          [
            "path",
            {
              "d": "M328 88L362 88L342 162L196 162Z",
              "fill": "url(#of-cn)",
              "opacity": ".8"
            }
          ],
          [
            "path",
            {
              "d": "M252 154C246 141 238 127 228 114",
              "fill": "none",
              "stroke": "#2E7A52",
              "strokeWidth": "1.8"
            }
          ],
          [
            "path",
            {
              "d": "M234 124C224 127 213 120 210 109C221 108 231 114 234 124Z",
              "fill": "url(#of-la)",
              "stroke": "#12301F",
              "strokeWidth": "1.3"
            }
          ],
          [
            "path",
            {
              "d": "M232 122Q222 115 213 111",
              "fill": "none",
              "stroke": "#D6F2DF",
              "strokeWidth": "0.9",
              "opacity": ".75"
            }
          ],
          [
            "path",
            {
              "d": "M225 117C225 107 232 99 243 96C243 107 237 115 225 117Z",
              "fill": "url(#of-lb)",
              "stroke": "#12301F",
              "strokeWidth": "1.25"
            }
          ],
          [
            "path",
            {
              "d": "M227 114Q233 104 240 99",
              "fill": "none",
              "stroke": "#D6F2DF",
              "strokeWidth": "0.9",
              "opacity": ".7"
            }
          ],
          [
            "path",
            {
              "d": "M243 138C233 141 220 136 214 127C225 124 237 129 243 138Z",
              "fill": "url(#of-lb)",
              "stroke": "#12301F",
              "strokeWidth": "1.3"
            }
          ],
          [
            "path",
            {
              "d": "M240 136Q229 132 218 129",
              "fill": "none",
              "stroke": "#D6F2DF",
              "strokeWidth": "0.9",
              "opacity": ".7"
            }
          ],
          [
            "ellipse",
            {
              "cx": "341",
              "cy": "88",
              "rx": "27",
              "ry": "27",
              "fill": "url(#of-lg)",
              "className": "q-pulse q-of-lamp",
              "opacity": ".85"
            }
          ],
          [
            "path",
            {
              "d": "M343 88V152",
              "fill": "none",
              "stroke": "#12301F",
              "strokeWidth": "5.8"
            }
          ],
          [
            "path",
            {
              "d": "M343 88V152",
              "fill": "none",
              "stroke": "url(#of-go)",
              "strokeWidth": "3.2"
            }
          ],
          [
            "ellipse",
            {
              "cx": "343",
              "cy": "154.5",
              "rx": "20",
              "ry": "5.5",
              "fill": "url(#of-bs)",
              "stroke": "#12301F",
              "strokeWidth": "1.6"
            }
          ],
          [
            "ellipse",
            {
              "cx": "343",
              "cy": "151.5",
              "rx": "20",
              "ry": "5.5",
              "fill": "url(#of-br)",
              "stroke": "#12301F",
              "strokeWidth": "1.7"
            }
          ],
          [
            "path",
            {
              "d": "M329 150C333 147.8 340 146.8 346 147",
              "fill": "none",
              "stroke": "#FFFFFF",
              "strokeWidth": "1.2",
              "opacity": ".6"
            }
          ],
          [
            "ellipse",
            {
              "cx": "343",
              "cy": "91",
              "rx": "4.2",
              "ry": "2.4",
              "fill": "url(#of-go)",
              "stroke": "#12301F",
              "strokeWidth": "1.2"
            }
          ],
          [
            "path",
            {
              "d": "M320 88C320 73 330 65 343 65C356 65 366 73 366 88Z",
              "fill": "url(#of-lp)",
              "stroke": "#12301F",
              "strokeWidth": "1.8"
            }
          ],
          [
            "path",
            {
              "d": "M328 81C330 74 335 70 341 68.5",
              "fill": "none",
              "stroke": "#FFFFFF",
              "strokeWidth": "2.2",
              "opacity": ".65"
            }
          ],
          [
            "path",
            {
              "d": "M348 68.5C355 70 360 75 362 81",
              "fill": "none",
              "stroke": "#FFE9B0",
              "strokeWidth": "1.2",
              "opacity": ".45"
            }
          ],
          [
            "rect",
            {
              "x": "318",
              "y": "85.5",
              "width": "50",
              "height": "5.5",
              "rx": "2.75",
              "fill": "url(#of-go)",
              "stroke": "#12301F",
              "strokeWidth": "1.6"
            }
          ],
          [
            "g",
            {
              "fill": "none",
              "stroke": "#FDECA8",
              "strokeWidth": "1.8"
            },
            [
              [
                "path",
                {
                  "className": "q-of-ripple q-of-ripple--1",
                  "d": "M258 108A24 24 0 0 1 306 108"
                }
              ],
              [
                "path",
                {
                  "className": "q-of-ripple q-of-ripple--2",
                  "d": "M250 108A32 32 0 0 1 314 108"
                }
              ],
              [
                "path",
                {
                  "className": "q-of-ripple q-of-ripple--3",
                  "d": "M242 108A40 40 0 0 1 322 108"
                }
              ]
            ]
          ],
          [
            "ellipse",
            {
              "cx": "282",
              "cy": "167",
              "rx": "45",
              "ry": "6",
              "fill": "#06190F",
              "opacity": ".3"
            }
          ],
          [
            "ellipse",
            {
              "cx": "282",
              "cy": "160",
              "rx": "38",
              "ry": "7.2",
              "fill": "url(#of-bs)",
              "stroke": "#12301F",
              "strokeWidth": "1.7"
            }
          ],
          [
            "ellipse",
            {
              "cx": "282",
              "cy": "156.5",
              "rx": "38",
              "ry": "8",
              "fill": "url(#of-bt)",
              "stroke": "#12301F",
              "strokeWidth": "1.8"
            }
          ],
          [
            "ellipse",
            {
              "cx": "282",
              "cy": "156",
              "rx": "29.5",
              "ry": "5.6",
              "fill": "none",
              "stroke": "#C9A24E",
              "strokeWidth": "1.1",
              "opacity": ".8"
            }
          ],
          [
            "ellipse",
            {
              "cx": "282",
              "cy": "155.5",
              "rx": "26",
              "ry": "4",
              "fill": "#B7A17A",
              "opacity": ".45"
            }
          ],
          [
            "path",
            {
              "d": "M247 153C247 131 261 114 282 113C303 114 317 131 317 153Z",
              "fill": "url(#of-br)"
            }
          ],
          [
            "g",
            {
              "clipPath": "url(#of-bc)"
            },
            [
              [
                "path",
                {
                  "d": "M247 153C253 141 271 136 282 136C296 136 310 142 317 153Z",
                  "fill": "#7A3F14",
                  "opacity": ".2"
                }
              ],
              [
                "path",
                {
                  "d": "M255 145C257 130 267 120 280 118",
                  "fill": "none",
                  "stroke": "#FFFFFF",
                  "strokeWidth": "4.2",
                  "opacity": ".72"
                }
              ],
              [
                "path",
                {
                  "d": "M290 118C300 120 307 127 311 136",
                  "fill": "none",
                  "stroke": "#FFF2C4",
                  "strokeWidth": "1.8",
                  "opacity": ".5"
                }
              ],
              [
                "path",
                {
                  "d": "M253 149C269 154 297 154 313 149",
                  "fill": "none",
                  "stroke": "#FFE7A6",
                  "strokeWidth": "1.3",
                  "opacity": ".45"
                }
              ]
            ]
          ],
          [
            "path",
            {
              "d": "M247 153C247 131 261 114 282 113C303 114 317 131 317 153Z",
              "fill": "none",
              "stroke": "#12301F",
              "strokeWidth": "1.8"
            }
          ],
          [
            "rect",
            {
              "x": "243",
              "y": "149.5",
              "width": "78",
              "height": "6",
              "rx": "3",
              "fill": "url(#of-go)",
              "stroke": "#12301F",
              "strokeWidth": "1.8"
            }
          ],
          [
            "path",
            {
              "d": "M249 151.2H315",
              "fill": "none",
              "stroke": "#FFFFFF",
              "strokeWidth": "1.2",
              "opacity": ".48"
            }
          ],
          [
            "ellipse",
            {
              "cx": "282",
              "cy": "112.5",
              "rx": "8.5",
              "ry": "2.8",
              "fill": "url(#of-go)",
              "stroke": "#12301F",
              "strokeWidth": "1.4"
            }
          ],
          [
            "rect",
            {
              "x": "278.5",
              "y": "100",
              "width": "7",
              "height": "14",
              "rx": "2.5",
              "fill": "url(#of-go)",
              "stroke": "#12301F",
              "strokeWidth": "1.5"
            }
          ],
          [
            "rect",
            {
              "x": "271",
              "y": "92.5",
              "width": "22",
              "height": "9.5",
              "rx": "4.75",
              "fill": "url(#of-pg)",
              "stroke": "#12301F",
              "strokeWidth": "1.7"
            }
          ],
          [
            "path",
            {
              "d": "M276 94.8H288",
              "fill": "none",
              "stroke": "#FFFFFF",
              "strokeWidth": "1.2",
              "opacity": ".7"
            }
          ],
          [
            "ellipse",
            {
              "cx": "222",
              "cy": "166",
              "rx": "30",
              "ry": "4.5",
              "fill": "#06190F",
              "opacity": ".28"
            }
          ],
          [
            "g",
            {
              "transform": "translate(221 139) rotate(-18)"
            },
            [
              [
                "rect",
                {
                  "x": "-21",
                  "y": "-13",
                  "width": "42",
                  "height": "26",
                  "rx": "4",
                  "fill": "url(#of-tb)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.5"
                }
              ],
              [
                "path",
                {
                  "d": "M-17 -13H17A4 4 0 0 1 21 -9V-8H-21V-9A4 4 0 0 1 -17 -13Z",
                  "fill": "#8FC3A8",
                  "opacity": ".7"
                }
              ],
              [
                "path",
                {
                  "d": "M11 -12.5V12.5",
                  "fill": "none",
                  "stroke": "#3D6B53",
                  "strokeWidth": "1",
                  "strokeDasharray": "1.5 2.6",
                  "opacity": ".45"
                }
              ]
            ]
          ],
          [
            "g",
            {
              "transform": "translate(222 146) rotate(-7)"
            },
            [
              [
                "rect",
                {
                  "x": "-21",
                  "y": "-13",
                  "width": "42",
                  "height": "26",
                  "rx": "4",
                  "fill": "url(#of-pp)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.5"
                }
              ],
              [
                "path",
                {
                  "d": "M-17 -13H17A4 4 0 0 1 21 -9V-7H-21V-9A4 4 0 0 1 -17 -13Z",
                  "fill": "url(#of-mn)",
                  "opacity": ".92"
                }
              ],
              [
                "path",
                {
                  "d": "M11 -12.5V12.5",
                  "fill": "none",
                  "stroke": "#12301F",
                  "strokeWidth": "1",
                  "strokeDasharray": "1.5 2.6",
                  "opacity": ".42"
                }
              ]
            ]
          ],
          [
            "g",
            {
              "transform": "translate(228 154) rotate(4)"
            },
            [
              [
                "rect",
                {
                  "x": "-21",
                  "y": "-13",
                  "width": "42",
                  "height": "26",
                  "rx": "4",
                  "fill": "url(#of-pp)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.6"
                }
              ],
              [
                "path",
                {
                  "d": "M-17 -13H17A4 4 0 0 1 21 -9V-7H-21V-9A4 4 0 0 1 -17 -13Z",
                  "fill": "url(#of-mn)",
                  "opacity": ".95"
                }
              ],
              [
                "path",
                {
                  "d": "M-20 -6.6H20",
                  "fill": "none",
                  "stroke": "#12301F",
                  "strokeWidth": "0.8",
                  "opacity": ".2"
                }
              ],
              [
                "path",
                {
                  "d": "M-17 -10.7H4",
                  "fill": "none",
                  "stroke": "#FFFFFF",
                  "strokeWidth": "1.3",
                  "opacity": ".6"
                }
              ],
              [
                "path",
                {
                  "d": "M11 -12.5V12.5",
                  "fill": "none",
                  "stroke": "#12301F",
                  "strokeWidth": "1",
                  "strokeDasharray": "1.5 2.6",
                  "opacity": ".45"
                }
              ],
              [
                "text",
                {
                  "x": "-4.5",
                  "y": "6.2",
                  "fontFamily": "'Plus Jakarta Sans','Segoe UI',Arial,sans-serif",
                  "fontSize": "10.5",
                  "fontWeight": "800",
                  "fill": "#155034",
                  "textAnchor": "middle",
                  "letterSpacing": "0.2"
                },
                [
                  "#01"
                ]
              ],
              [
                "path",
                {
                  "d": "M14.5 -5H18.5M14.5 -1H18.5M14.5 3H18.5M14.5 7H18.5",
                  "fill": "none",
                  "stroke": "#2A5B42",
                  "strokeWidth": "0.9",
                  "opacity": ".45"
                }
              ]
            ]
          ],
          [
            "g",
            {
              "fill": "#FDECA8"
            },
            [
              [
                "path",
                {
                  "className": "q-twinkle q-tw-d1",
                  "transform": "translate(218 95) scale(.72)",
                  "d": "M0 -7Q1.1 -1.1 7 0Q1.1 1.1 0 7Q-1.1 1.1 -7 0Q-1.1 -1.1 0 -7Z"
                }
              ],
              [
                "path",
                {
                  "className": "q-twinkle q-tw-d2",
                  "transform": "translate(307 52) scale(.62)",
                  "d": "M0 -7Q1.1 -1.1 7 0Q1.1 1.1 0 7Q-1.1 1.1 -7 0Q-1.1 -1.1 0 -7Z"
                }
              ],
              [
                "path",
                {
                  "className": "q-twinkle q-tw-d3",
                  "transform": "translate(360 46) scale(.85)",
                  "d": "M0 -7Q1.1 -1.1 7 0Q1.1 1.1 0 7Q-1.1 1.1 -7 0Q-1.1 -1.1 0 -7Z"
                }
              ]
            ]
          ]
        ]
      ]
    ]
  ],
  "retail": [
    "svg",
    {
      "className": "q-art-bg",
      "viewBox": "0 0 368 180",
      "preserveAspectRatio": "xMaxYMax slice",
      "shapeRendering": "geometricPrecision",
      "strokeLinecap": "round",
      "strokeLinejoin": "round",
      "aria-hidden": "true"
    },
    [
      [
        "defs",
        {},
        [
          [
            "radialGradient",
            {
              "id": "rl-gl"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FDECA8",
                  "stopOpacity": ".34"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.55",
                  "stopColor": "#FDECA8",
                  "stopOpacity": ".12"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#FDECA8",
                  "stopOpacity": "0"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rl-h1",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#4AA873",
                  "stopOpacity": ".42"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#3C9563",
                  "stopOpacity": ".16"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rl-h2",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#155034",
                  "stopOpacity": ".75"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#0C3120",
                  "stopOpacity": ".75"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rl-la",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#8FD3A6"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#3F9466"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rl-lb",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#6FBF8D"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#2C7750"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rl-bg"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFFFFF"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.38",
                  "stopColor": "#FCF7EC"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.74",
                  "stopColor": "#F1E6D0"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#DFCEAF"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rl-gu"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#F1E6D0"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.45",
                  "stopColor": "#E3D2B6"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#C6AE85"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rl-bd"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#EC9366"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.55",
                  "stopColor": "#D9744A"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#A84E2C"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rl-rp",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFE9A6"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.5",
                  "stopColor": "#F5BC52"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#D88A1F"
                }
              ]
            ]
          ],
          [
            "radialGradient",
            {
              "id": "rl-go",
              "cx": ".35",
              "cy": ".3",
              "r": ".8"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFF6D2"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.45",
                  "stopColor": "#FFD36E"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.85",
                  "stopColor": "#E7A235"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#B9741F"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rl-pp",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFFDF6"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.55",
                  "stopColor": "#F3E7CF"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#DCC9A6"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rl-tg",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFFDF6"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.6",
                  "stopColor": "#F5EAD4"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#DFCDAC"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rl-kt"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFE0A0"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#F0BE6A"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rl-kf",
              "x2": "0",
              "y2": "1"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#F3C77A"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.55",
                  "stopColor": "#DE9F48"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#B8732B"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rl-ks"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#C88C3E"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#9C6326"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rl-rb"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#B7E6C9"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.45",
                  "stopColor": "#6FBF8D"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.85",
                  "stopColor": "#2F8559"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#1E5F3F"
                }
              ]
            ]
          ],
          [
            "radialGradient",
            {
              "id": "rl-rh",
              "cx": ".35",
              "cy": ".3",
              "r": ".8"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#E9F9EF"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.5",
                  "stopColor": "#8FD3A6"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#3F9466"
                }
              ]
            ]
          ],
          [
            "linearGradient",
            {
              "id": "rl-sh"
            },
            [
              [
                "stop",
                {
                  "offset": "0",
                  "stopColor": "#FFFFFF",
                  "stopOpacity": "0"
                }
              ],
              [
                "stop",
                {
                  "offset": "0.5",
                  "stopColor": "#FFFFFF",
                  "stopOpacity": ".68"
                }
              ],
              [
                "stop",
                {
                  "offset": "1",
                  "stopColor": "#FFFFFF",
                  "stopOpacity": "0"
                }
              ]
            ]
          ],
          [
            "clipPath",
            {
              "id": "rl-bc"
            },
            [
              [
                "path",
                {
                  "d": "M238 92C238 89 240 87 243 87H301C304 87 305 89 305 92L309 158C309 161 307 163 304 163H238C235 163 233 161 233 158Z"
                }
              ]
            ]
          ]
        ]
      ],
      [
        "ellipse",
        {
          "cx": "293",
          "cy": "104",
          "rx": "92",
          "ry": "86",
          "fill": "url(#rl-gl)"
        }
      ],
      [
        "circle",
        {
          "cx": "293",
          "cy": "104",
          "r": "64",
          "fill": "none",
          "stroke": "#FAF7F0",
          "strokeWidth": "0.8",
          "opacity": ".13"
        }
      ],
      [
        "circle",
        {
          "cx": "293",
          "cy": "104",
          "r": "77",
          "fill": "none",
          "stroke": "#FAF7F0",
          "strokeWidth": "0.8",
          "strokeDasharray": "1 5",
          "opacity": ".22"
        }
      ],
      [
        "path",
        {
          "d": "M0 158C52 138 98 172 166 160S264 126 368 146V180H0Z",
          "fill": "url(#rl-h1)"
        }
      ],
      [
        "path",
        {
          "d": "M0 158C52 138 98 172 166 160S264 126 368 146",
          "fill": "none",
          "stroke": "#8FD3A6",
          "strokeWidth": "0.8",
          "opacity": ".28"
        }
      ],
      [
        "path",
        {
          "d": "M0 172C70 156 132 180 208 170S312 153 368 164V180H0Z",
          "fill": "url(#rl-h2)"
        }
      ],
      [
        "g",
        {
          "className": "q-art-obj"
        },
        [
          [
            "path",
            {
              "d": "M318 156C334 142 350 124 361 106",
              "fill": "none",
              "stroke": "#2E7A52",
              "strokeWidth": "1.8"
            }
          ],
          [
            "path",
            {
              "d": "M356 116C350 106 354 92 364 86C366 98 363 109 356 116Z",
              "fill": "url(#rl-la)",
              "stroke": "#12301F",
              "strokeWidth": "1.3"
            }
          ],
          [
            "path",
            {
              "d": "M357 113Q359 100 364 90",
              "fill": "none",
              "stroke": "#D6F2DF",
              "strokeWidth": "0.9",
              "opacity": ".75"
            }
          ],
          [
            "path",
            {
              "d": "M347 131C353 121 362 119 367 122C364 133 356 138 347 131Z",
              "fill": "url(#rl-lb)",
              "stroke": "#12301F",
              "strokeWidth": "1.2"
            }
          ],
          [
            "path",
            {
              "d": "M238 156C230 141 220 123 208 106",
              "fill": "none",
              "stroke": "#2E7A52",
              "strokeWidth": "1.8"
            }
          ],
          [
            "path",
            {
              "d": "M223 130C212 131 199 123 196 110C208 110 219 118 223 130Z",
              "fill": "url(#rl-la)",
              "stroke": "#12301F",
              "strokeWidth": "1.3"
            }
          ],
          [
            "path",
            {
              "d": "M221 127Q210 119 199 113",
              "fill": "none",
              "stroke": "#D6F2DF",
              "strokeWidth": "1",
              "opacity": ".75"
            }
          ],
          [
            "path",
            {
              "d": "M232 145C221 148 207 144 201 135C213 132 226 136 232 145Z",
              "fill": "url(#rl-lb)",
              "stroke": "#12301F",
              "strokeWidth": "1.3"
            }
          ],
          [
            "path",
            {
              "d": "M229 143Q216 139 204 136",
              "fill": "none",
              "stroke": "#D6F2DF",
              "strokeWidth": "1",
              "opacity": ".75"
            }
          ],
          [
            "path",
            {
              "d": "M213 119C213 109 221 101 232 98C232 109 225 117 213 119Z",
              "fill": "url(#rl-lb)",
              "stroke": "#12301F",
              "strokeWidth": "1.25"
            }
          ],
          [
            "path",
            {
              "d": "M215 116Q222 106 229 101",
              "fill": "none",
              "stroke": "#D6F2DF",
              "strokeWidth": "0.9",
              "opacity": ".7"
            }
          ],
          [
            "g",
            {
              "fill": "none"
            },
            [
              [
                "path",
                {
                  "d": "M258 88C253 45 299 43 294 88",
                  "stroke": "#12301F",
                  "strokeWidth": "7"
                }
              ],
              [
                "path",
                {
                  "d": "M258 88C253 45 299 43 294 88",
                  "stroke": "url(#rl-rp)",
                  "strokeWidth": "4.4"
                }
              ],
              [
                "path",
                {
                  "d": "M263 62L266 59M270 58L273 56M279 55L282 57M286 58L289 61M256 70L259 67",
                  "stroke": "#8A5B1C",
                  "strokeWidth": "0.9",
                  "opacity": ".45"
                }
              ]
            ]
          ],
          [
            "ellipse",
            {
              "cx": "285",
              "cy": "166.5",
              "rx": "65",
              "ry": "7",
              "fill": "#06190F",
              "opacity": ".3"
            }
          ],
          [
            "ellipse",
            {
              "cx": "342",
              "cy": "166",
              "rx": "28",
              "ry": "5",
              "fill": "#06190F",
              "opacity": ".3"
            }
          ],
          [
            "path",
            {
              "d": "M246 89L309 80L319 82L305 89Z",
              "fill": "#A78D64",
              "stroke": "#12301F",
              "strokeWidth": "1.4"
            }
          ],
          [
            "path",
            {
              "d": "M289 88L291 65Q291 63 293 63L304 65Q306 65 306 67L303 88Z",
              "fill": "url(#rl-pp)",
              "stroke": "#12301F",
              "strokeWidth": "1.5"
            }
          ],
          [
            "path",
            {
              "d": "M294 70H302M294 74H300M294 78H303M294 82H301",
              "fill": "none",
              "stroke": "#3E5749",
              "strokeWidth": "0.9",
              "opacity": ".5"
            }
          ],
          [
            "path",
            {
              "d": "M292.5 68L291.5 84",
              "fill": "none",
              "stroke": "#FFFFFF",
              "strokeWidth": "1.1",
              "opacity": ".5"
            }
          ],
          [
            "path",
            {
              "d": "M303 87L316 81C319 81 321 83 321 86L319 155C319 159 317 161 313 162L307 162Z",
              "fill": "url(#rl-gu)",
              "stroke": "#12301F",
              "strokeWidth": "1.8"
            }
          ],
          [
            "path",
            {
              "d": "M304 94L318 122L309 126Z",
              "fill": "#C9B087",
              "opacity": ".32"
            }
          ],
          [
            "path",
            {
              "d": "M311 84L313 121L309 159",
              "fill": "none",
              "stroke": "#8D7654",
              "strokeWidth": "1",
              "opacity": ".4"
            }
          ],
          [
            "path",
            {
              "d": "M315 88L316 150",
              "fill": "none",
              "stroke": "#FFFFFF",
              "strokeWidth": "1.2",
              "opacity": ".32"
            }
          ],
          [
            "path",
            {
              "d": "M238 92C238 89 240 87 243 87H301C304 87 305 89 305 92L309 158C309 161 307 163 304 163H238C235 163 233 161 233 158Z",
              "fill": "url(#rl-bg)"
            }
          ],
          [
            "g",
            {
              "clipPath": "url(#rl-bc)"
            },
            [
              [
                "path",
                {
                  "d": "M245 90L242 161",
                  "fill": "none",
                  "stroke": "#FFFFFF",
                  "strokeWidth": "3.2",
                  "opacity": ".55"
                }
              ],
              [
                "path",
                {
                  "d": "M298 86L305 86L310 164H300Z",
                  "fill": "#B89A6C",
                  "opacity": ".16"
                }
              ],
              [
                "path",
                {
                  "d": "M232 118C256 124 282 124 310 116L311 134C285 141 258 141 231 134Z",
                  "fill": "url(#rl-bd)"
                }
              ],
              [
                "path",
                {
                  "d": "M234 121C258 126.5 283 126 308 119.5",
                  "fill": "none",
                  "stroke": "#FFE2A6",
                  "strokeWidth": "1.1",
                  "opacity": ".6"
                }
              ],
              [
                "path",
                {
                  "d": "M234 132C258 138 283 138 309 131.5",
                  "fill": "none",
                  "stroke": "#FFE2A6",
                  "strokeWidth": "1",
                  "opacity": ".4"
                }
              ],
              [
                "path",
                {
                  "d": "M298 119L310 116L311 134L299 138Z",
                  "fill": "#8F3F22",
                  "opacity": ".18"
                }
              ],
              [
                "path",
                {
                  "d": "M235 159H308",
                  "fill": "none",
                  "stroke": "#12301F",
                  "strokeWidth": "1",
                  "opacity": ".14"
                }
              ],
              [
                "path",
                {
                  "className": "q-shimmer q-rl-sheen",
                  "d": "M274 80L289 80L258 168L243 168Z",
                  "fill": "url(#rl-sh)"
                }
              ]
            ]
          ],
          [
            "path",
            {
              "d": "M238 92C238 89 240 87 243 87H301C304 87 305 89 305 92L309 158C309 161 307 163 304 163H238C235 163 233 161 233 158Z",
              "fill": "none",
              "stroke": "#12301F",
              "strokeWidth": "1.8"
            }
          ],
          [
            "g",
            {
              "fill": "none"
            },
            [
              [
                "path",
                {
                  "d": "M250 88C246 52 290 48 286 88",
                  "stroke": "#12301F",
                  "strokeWidth": "7.2"
                }
              ],
              [
                "path",
                {
                  "d": "M250 88C246 52 290 48 286 88",
                  "stroke": "url(#rl-rp)",
                  "strokeWidth": "4.6"
                }
              ],
              [
                "path",
                {
                  "d": "M252 73L255 71M254 64L258 62M260 57L264 56M268 53L272 53M277 53L281 55M283 58L286 62",
                  "stroke": "#8A5B1C",
                  "strokeWidth": "0.95",
                  "opacity": ".45"
                }
              ]
            ]
          ],
          [
            "circle",
            {
              "cx": "250",
              "cy": "89",
              "r": "3.2",
              "fill": "url(#rl-go)",
              "stroke": "#12301F",
              "strokeWidth": "1.3"
            }
          ],
          [
            "circle",
            {
              "cx": "250",
              "cy": "89",
              "r": "1.1",
              "fill": "#12301F",
              "opacity": ".5"
            }
          ],
          [
            "circle",
            {
              "cx": "286",
              "cy": "89",
              "r": "3.2",
              "fill": "url(#rl-go)",
              "stroke": "#12301F",
              "strokeWidth": "1.3"
            }
          ],
          [
            "circle",
            {
              "cx": "286",
              "cy": "89",
              "r": "1.1",
              "fill": "#12301F",
              "opacity": ".5"
            }
          ],
          [
            "path",
            {
              "d": "M286 88C295 88 304 92 309.5 99.3",
              "fill": "none",
              "stroke": "#B9741F",
              "strokeWidth": "1.4"
            }
          ],
          [
            "g",
            {
              "transform": "rotate(20 314 102)"
            },
            [
              [
                "rect",
                {
                  "x": "305",
                  "y": "95",
                  "width": "21",
                  "height": "12",
                  "rx": "2.5",
                  "fill": "url(#rl-tg)",
                  "stroke": "#12301F",
                  "strokeWidth": "1.4"
                }
              ],
              [
                "circle",
                {
                  "cx": "309",
                  "cy": "101",
                  "r": "1.4",
                  "fill": "#F3E7CF",
                  "stroke": "#12301F",
                  "strokeWidth": "1"
                }
              ],
              [
                "path",
                {
                  "d": "M313 99H322M313 102.5H319",
                  "fill": "none",
                  "stroke": "#D9744A",
                  "strokeWidth": "1.2"
                }
              ]
            ]
          ],
          [
            "path",
            {
              "d": "M323 140L331 131L364 133L356 143Z",
              "fill": "url(#rl-kt)",
              "stroke": "#12301F",
              "strokeWidth": "1.6"
            }
          ],
          [
            "path",
            {
              "d": "M323 140L356 143L356 160L323 158Z",
              "fill": "url(#rl-kf)",
              "stroke": "#12301F",
              "strokeWidth": "1.6"
            }
          ],
          [
            "path",
            {
              "d": "M356 143L364 133L364 150L356 160Z",
              "fill": "url(#rl-ks)",
              "stroke": "#12301F",
              "strokeWidth": "1.6"
            }
          ],
          [
            "path",
            {
              "d": "M324 140.6L355 143.1",
              "fill": "none",
              "stroke": "#FFFFFF",
              "strokeWidth": "1.1",
              "opacity": ".35"
            }
          ],
          [
            "circle",
            {
              "cx": "328",
              "cy": "150",
              "r": "0.8",
              "fill": "#9C6326",
              "opacity": ".35"
            }
          ],
          [
            "circle",
            {
              "cx": "350",
              "cy": "154",
              "r": "0.8",
              "fill": "#9C6326",
              "opacity": ".35"
            }
          ],
          [
            "circle",
            {
              "cx": "332",
              "cy": "155",
              "r": "0.8",
              "fill": "#9C6326",
              "opacity": ".3"
            }
          ],
          [
            "path",
            {
              "d": "M342.5 132.2L349 132.7L346.5 143.3L340.5 142.8Z",
              "fill": "url(#rl-rb)",
              "stroke": "#12301F",
              "strokeWidth": "1.2"
            }
          ],
          [
            "path",
            {
              "d": "M358.5 132.6L362.5 132.9L362.5 151.9L358.5 156.9Z",
              "fill": "#2C7750",
              "stroke": "#12301F",
              "strokeWidth": "1.2"
            }
          ],
          [
            "path",
            {
              "d": "M339 142.7L345 143.2L345 159.2L339 158.8Z",
              "fill": "url(#rl-rb)",
              "stroke": "#12301F",
              "strokeWidth": "1.2"
            }
          ],
          [
            "path",
            {
              "d": "M340.8 144V157.5",
              "fill": "none",
              "stroke": "#E9F9EF",
              "strokeWidth": "1.1",
              "opacity": ".45"
            }
          ],
          [
            "path",
            {
              "d": "M343 134.5C334 126 324 127 324 134C325 140 336 139 343 134.5Z",
              "fill": "url(#rl-rb)",
              "stroke": "#12301F",
              "strokeWidth": "1.3"
            }
          ],
          [
            "path",
            {
              "d": "M344 134.5C351 124 362 124 363 131C362 138 352 139 344 134.5Z",
              "fill": "url(#rl-rb)",
              "stroke": "#12301F",
              "strokeWidth": "1.3"
            }
          ],
          [
            "path",
            {
              "className": "q-rl-ribbon",
              "d": "M330 132C333 129.5 338 130 341 132",
              "fill": "none",
              "stroke": "#F0FFF5",
              "strokeWidth": "1.2",
              "opacity": ".65"
            }
          ],
          [
            "path",
            {
              "className": "q-rl-ribbon q-rl-ribbon--2",
              "d": "M349 131.5C352 128 357 128 360 130.5",
              "fill": "none",
              "stroke": "#F0FFF5",
              "strokeWidth": "1.2",
              "opacity": ".65"
            }
          ],
          [
            "path",
            {
              "d": "M342 136C338 139 334 141.5 331 144",
              "fill": "none",
              "stroke": "#12301F",
              "strokeWidth": "4.4"
            }
          ],
          [
            "path",
            {
              "d": "M342 136C338 139 334 141.5 331 144",
              "fill": "none",
              "stroke": "url(#rl-rb)",
              "strokeWidth": "2.4"
            }
          ],
          [
            "path",
            {
              "d": "M345 136.5C348 139 351 141 353.5 143.5",
              "fill": "none",
              "stroke": "#12301F",
              "strokeWidth": "4.4"
            }
          ],
          [
            "path",
            {
              "d": "M345 136.5C348 139 351 141 353.5 143.5",
              "fill": "none",
              "stroke": "url(#rl-rb)",
              "strokeWidth": "2.4"
            }
          ],
          [
            "circle",
            {
              "cx": "343.5",
              "cy": "134.2",
              "r": "3.6",
              "fill": "url(#rl-rh)",
              "stroke": "#12301F",
              "strokeWidth": "1.3"
            }
          ],
          [
            "path",
            {
              "d": "M341.6 132.6C342.2 132 343 131.8 343.8 132",
              "fill": "none",
              "stroke": "#FFFFFF",
              "strokeWidth": "1",
              "opacity": ".7"
            }
          ],
          [
            "g",
            {
              "fill": "#FDECA8"
            },
            [
              [
                "path",
                {
                  "className": "q-twinkle q-tw-d1",
                  "transform": "translate(214 80) scale(.75)",
                  "d": "M0 -7Q1.1 -1.1 7 0Q1.1 1.1 0 7Q-1.1 1.1 -7 0Q-1.1 -1.1 0 -7Z"
                }
              ],
              [
                "path",
                {
                  "className": "q-twinkle q-tw-d2",
                  "transform": "translate(267 36) scale(.8)",
                  "d": "M0 -7Q1.1 -1.1 7 0Q1.1 1.1 0 7Q-1.1 1.1 -7 0Q-1.1 -1.1 0 -7Z"
                }
              ],
              [
                "path",
                {
                  "className": "q-twinkle q-tw-d3",
                  "transform": "translate(354 62) scale(.9)",
                  "d": "M0 -7Q1.1 -1.1 7 0Q1.1 1.1 0 7Q-1.1 1.1 -7 0Q-1.1 -1.1 0 -7Z"
                }
              ]
            ]
          ]
        ]
      ]
    ]
  ]
} as const;

export const QALART_GOOGLE_MARK_AST = ["svg",{"viewBox":"0 0 24 24","width":"19","height":"19","aria-hidden":"true"},[["path",{"fill":"#4285F4","d":"M21.8 12.23c0-.72-.06-1.42-.18-2.09H12v3.96h5.5a4.7 4.7 0 0 1-2.04 3.09v2.57h3.3c1.93-1.78 3.04-4.4 3.04-7.53Z"}],["path",{"fill":"#34A853","d":"M12 22.2c2.76 0 5.07-.91 6.76-2.47l-3.3-2.57c-.91.61-2.08.98-3.46.98-2.66 0-4.92-1.8-5.73-4.21H2.86v2.65A10.2 10.2 0 0 0 12 22.2Z"}],["path",{"fill":"#FBBC05","d":"M6.27 13.93a6.12 6.12 0 0 1 0-3.86V7.42H2.86a10.2 10.2 0 0 0 0 9.16l3.41-2.65Z"}],["path",{"fill":"#EA4335","d":"M12 5.86c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.06 2.8 14.75 1.8 12 1.8a10.2 10.2 0 0 0-9.14 5.62l3.41 2.65c.81-2.41 3.07-4.21 5.73-4.21Z"}]]] as const;

export const QALART_FX_COUNTER_AST = ["svg",{"viewBox":"0 0 32 32","width":"26","height":"26","aria-hidden":"true","stroke":"#12301F","strokeWidth":"1.6","strokeLinejoin":"round","strokeLinecap":"round"},[["path",{"d":"M7 14v12h18V14","fill":"#FFFFFF"}],["path",{"d":"M13 26v-7h6v7","fill":"#FDECA8"}],["path",{"d":"M7 6h18l3 7c0 2-1.500 3.300-3.200 3.300s-3.100-1.300-3.100-3.300c0 2-1.500 3.300-3.350 3.300S13 15 13 13c0 2-1.400 3.300-3.150 3.300S6.700 15 6.700 13c0 2-1 3.300-2.700 3.300V13z","fill":"#D9744A"}]]] as const;

export type QalartIconName = keyof typeof QALART_ICONS_AST;
export type QalartHeroName = keyof typeof QALART_HEROES_AST;
export type QalartSceneName = keyof typeof QALART_SCENES_AST;
export type QalartBizName = keyof typeof QALART_BIZ_AST;
export type QalartFoodName = keyof typeof QALART_FOOD_AST;
export type QalartQrName = keyof typeof QALART_QR_AST;

export function QIcon({
  name,
  size = 20,
  className,
}: {
  name: QalartIconName;
  size?: number;
  className?: string;
}) {
  const ast = QALART_ICONS_AST[name] ?? QALART_ICONS_AST.info;
  return renderRootSvg(ast, {
    width: size,
    height: size,
    className: className ? `q-ico ${className}` : 'q-ico',
  });
}

export function QHero({ name, className }: { name: QalartHeroName; className?: string }) {
  return renderRootSvg(QALART_HEROES_AST[name], className ? { className } : {});
}

export function QScene({ name, className }: { name: QalartSceneName; className?: string }) {
  return renderRootSvg(QALART_SCENES_AST[name], {
    className: className ? `q-scene ${className}` : 'q-scene',
    'data-scene': name,
  });
}

export function QBizArt({
  name,
  size = 32,
  className,
}: {
  name: QalartBizName;
  size?: number;
  className?: string;
}) {
  return renderRootSvg(QALART_BIZ_AST[name] ?? QALART_BIZ_AST.cafe, {
    width: size,
    height: size,
    ...(className ? { className } : {}),
  });
}

export function QFoodArt({
  name,
  size = 44,
  className,
}: {
  name: QalartFoodName;
  size?: number;
  className?: string;
}) {
  return renderRootSvg(QALART_FOOD_AST[name] ?? QALART_FOOD_AST.coffee_cup, {
    width: size,
    height: size,
    ...(className ? { className } : {}),
  });
}

export function QQrArt({
  name,
  size = 120,
  className,
  code,
}: {
  name: QalartQrName;
  size?: number;
  className?: string;
  code?: string;
}) {
  const safeCode = (code ?? '').trim() || 'QALART';
  return renderRootSvg(
    QALART_QR_AST[name],
    {
      width: size,
      height: size,
      ...(className ? { className } : {}),
    },
    (text) => (text === '{{CODE}}' ? safeCode : text),
  );
}

export function QTicketArt({ bizType = 'cafe' }: { bizType?: string }) {
  const key = (
    Object.prototype.hasOwnProperty.call(QALART_TICKET_ART_AST, bizType)
      ? bizType
      : 'cafe'
  ) as QalartBizName;
  return renderRootSvg(QALART_TICKET_ART_AST[key]);
}

export function QGoogleMark({ size = 19 }: { size?: number }) {
  return renderRootSvg(QALART_GOOGLE_MARK_AST, { width: size, height: size });
}

export function QFxCounter({ size = 26 }: { size?: number }) {
  return renderRootSvg(QALART_FX_COUNTER_AST, { width: size, height: size });
}

export type QToastArtKind = 'ban' | 'unban' | 'delete' | 'print' | 'spark';

/**
 * Handcrafted multi-tone illustrated emblems for floating toasts and device/block rows,
 * matching Qalart's warm editorial squircle style (zero generic solid green circles).
 */
export function QToastArt({
  kind,
  size = 22,
  className,
}: {
  kind: QToastArtKind;
  size?: number;
  className?: string;
}) {
  const stroke = 'var(--toast-ink, #1A2B20)';
  const cls = className ? `q-toast-art ${className}` : 'q-toast-art';

  if (kind === 'ban') {
    // Sleek two-tone tilted phone/card with warm coral accent & crisp slash mark
    return (
      <svg
        viewBox="0 0 24 24"
        width={size}
        height={size}
        fill="none"
        className={cls}
        aria-hidden="true"
        data-toast-art="ban"
      >
        <g transform="rotate(-8 12 12)">
          <rect
            x="6.5"
            y="3.5"
            width="11"
            height="17"
            rx="3"
            fill="var(--toast-paper, #FFFDF9)"
            stroke={stroke}
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <rect
            x="8.2"
            y="5.8"
            width="7.6"
            height="10.2"
            rx="1.4"
            fill="var(--toast-accent-soft, #F7B7A2)"
            stroke="none"
          />
          <line
            x1="10.6"
            y1="18.1"
            x2="13.4"
            y2="18.1"
            stroke={stroke}
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </g>
        <line
          x1="4.8"
          y1="19.2"
          x2="19.2"
          y2="4.8"
          stroke="var(--toast-slash-halo, #FCE0D2)"
          strokeWidth="4.2"
          strokeLinecap="round"
        />
        <line
          x1="5"
          y1="19"
          x2="19"
          y2="5"
          stroke="var(--toast-accent, #C24432)"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (kind === 'unban') {
    // Warm mint-filled ticket badge with crisp forest check & tiny spark
    return (
      <svg
        viewBox="0 0 24 24"
        width={size}
        height={size}
        fill="none"
        className={cls}
        aria-hidden="true"
        data-toast-art="unban"
      >
        <path
          d="M4.5 7.8a2.2 2.2 0 0 1 2.2-2.2h10.6a2.2 2.2 0 0 1 2.2 2.2v2.1a2.1 2.1 0 0 0 0 4.2v2.1a2.2 2.2 0 0 1-2.2 2.2H6.7a2.2 2.2 0 0 1-2.2-2.2v-2.1a2.1 2.1 0 0 0 0-4.2V7.8Z"
          fill="var(--toast-paper, #F4FBF6)"
          stroke={stroke}
          strokeWidth="1.65"
          strokeLinejoin="round"
        />
        <path
          d="M7.6 12.1 10.6 15l5.9-5.8"
          stroke="var(--toast-accent, #1F6B41)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M19.4 3.4l.55 1.35 1.35.55-1.35.55-.55 1.35-.55-1.35-1.35-.55 1.35-.55.55-1.35Z"
          fill="var(--toast-spark, #E5A23C)"
          stroke="none"
        />
      </svg>
    );
  }

  if (kind === 'delete') {
    // Warm peach-filled mini ticket fold with clean undo-arrow accent
    return (
      <svg
        viewBox="0 0 24 24"
        width={size}
        height={size}
        fill="none"
        className={cls}
        aria-hidden="true"
        data-toast-art="delete"
      >
        <path
          d="M5 7.5a2 2 0 0 1 2-2h7.6L19 9.9v6.6a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-9Z"
          fill="var(--toast-paper, #FFF9F4)"
          stroke={stroke}
          strokeWidth="1.65"
          strokeLinejoin="round"
        />
        <path
          d="M14.2 5.6V9.2a.9.9 0 0 0 .9.9h3.6"
          fill="var(--toast-accent-soft, #F6B99B)"
          stroke={stroke}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M14.7 13.7a3.2 3.2 0 0 0-5.4-2.1L8 12.9"
          stroke="var(--toast-accent, #C24D2C)"
          strokeWidth="1.85"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M7.8 9.8v3.2h3.2"
          stroke="var(--toast-accent, #C24D2C)"
          strokeWidth="1.85"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (kind === 'print') {
    // Soft sky-filled mini thermal printer with crisp paper ticket strip
    return (
      <svg
        viewBox="0 0 24 24"
        width={size}
        height={size}
        fill="none"
        className={cls}
        aria-hidden="true"
        data-toast-art="print"
      >
        <path
          d="M7.5 8V4.6a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1V8"
          fill="var(--toast-paper, #FFFFFF)"
          stroke={stroke}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <rect
          x="3.8"
          y="7.8"
          width="16.4"
          height="8.4"
          rx="2.6"
          fill="var(--toast-accent-soft, #9BCBED)"
          stroke={stroke}
          strokeWidth="1.65"
          strokeLinejoin="round"
        />
        <circle cx="16.6" cy="11.2" r="1.1" fill="var(--toast-accent, #1F5B82)" />
        <path
          d="M7.4 13.5h9.2v6a.9.9 0 0 1-.9.9H8.3a.9.9 0 0 1-.9-.9v-6Z"
          fill="var(--toast-paper, #FFFFFF)"
          stroke={stroke}
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <line x1="9.7" y1="16" x2="14.3" y2="16" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" />
        <line x1="9.7" y1="18.2" x2="12.9" y2="18.2" stroke="var(--toast-accent, #2A6E9A)" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    );
  }

  // 'spark' — warm butter-filled Qalart brass counter bell with gentle chime arc
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      className={cls}
      aria-hidden="true"
      data-toast-art="spark"
    >
      <path
        d="M5.6 15.8a6.4 6.4 0 0 1 12.8 0v.8H5.6v-.8Z"
        fill="var(--toast-accent-soft, #F7CE68)"
        stroke={stroke}
        strokeWidth="1.65"
        strokeLinejoin="round"
      />
      <rect
        x="3.8"
        y="16.5"
        width="16.4"
        height="3.2"
        rx="1.6"
        fill="var(--toast-paper, #FFFDF5)"
        stroke={stroke}
        strokeWidth="1.6"
      />
      <line x1="12" y1="9.4" x2="12" y2="7.4" stroke={stroke} strokeWidth="1.7" strokeLinecap="round" />
      <circle cx="12" cy="6.6" r="1.35" fill="var(--toast-accent, #C27B18)" stroke={stroke} strokeWidth="1.3" />
      <path
        d="M6.4 7.6a7.8 7.8 0 0 1 2.5-2.1M17.6 7.6a7.8 7.8 0 0 0-2.5-2.1"
        stroke="var(--toast-accent, #C27B18)"
        strokeWidth="1.65"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function QalartBrandLogo({
  size = 64,
  className,
  label = 'Qalart',
}: {
  size?: number;
  className?: string;
  label?: string;
}) {
  const rawId = useId();
  const gid = `qlRingGrad_${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <svg
      viewBox="0 0 320 320"
      width={size}
      height={size}
      role="img"
      aria-label={label}
      className={className}
    >
      <defs>
        <linearGradient
          id={gid}
          x1="56"
          y1="142"
          x2="228"
          y2="142"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#CFEAD9" />
          <stop offset="62%" stopColor="#CFEAD9" />
          <stop offset="88%" stopColor="#B8DDF5" />
          <stop offset="100%" stopColor="#B8DDF5" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="320" height="320" rx="72" ry="72" fill="var(--forest,#236B43)" />
      <path
        d="M 169.96 221.9 A 84 84 0 1 1 218.2 181.4"
        fill="none"
        stroke={`url(#${gid})`}
        strokeWidth="34"
        strokeLinecap="butt"
      />
      <circle cx="149" cy="152" r="20.5" fill="#CFEAD9" />
      <rect x="167.4" y="170.9" width="34.2" height="34.2" rx="8" ry="8" fill="#B8DDF5" />
      <polygon points="215.8,199.8 196.5,234.2 235.1,234.2" fill="#FDECA8" />
      <polygon
        points="271.6,256.55 261.15,275.2 240.25,275.2 229.8,256.55 240.25,237.9 261.15,237.9"
        fill="#F6B08E"
      />
    </svg>
  );
}
