'use client'

/** CSS connector-line rules for the CSS tree layout, injected once. */
export default function TreeLinesStyle() {
  return (
    <style
      dangerouslySetInnerHTML={{
        __html: `
        .css-tree ul {
          padding-top: 30px;
          position: relative;
          display: flex;
          justify-content: center;
          padding-left: 0;
          user-select: none;
        }

        /* --drop: how far left of the middle a couple's child of the family
           stands, so the line lands on that person and not on the spouse. */
        .css-tree li {
          --drop: 0px;
          float: left; text-align: center;
          list-style-type: none;
          position: relative;
          padding: 30px 5px 0 5px;
        }

        /* Connecting lines */
        .css-tree li::before, .css-tree li::after {
          content: '';
          position: absolute; top: 0; right: calc(50% + var(--drop));
          border-top: 2px solid #a8a29e;
          width: calc(50% - var(--drop)); height: 30px;
        }
        .css-tree li::after {
          right: auto; left: calc(50% - var(--drop));
          width: calc(50% + var(--drop));
          border-left: 2px solid #a8a29e;
        }

        /* Remove left-right connectors from elements without siblings */
        .css-tree li:only-child::after {
          display: none;
        }
        .css-tree li:only-child::before {
          content: '';
          position: absolute;
          top: 0;
          right: auto;
          left: calc(50% - var(--drop));
          border-left: 2px solid #a8a29e;
          width: var(--drop);
          height: 30px;
        }

        /* Remove top connector from first child */
        .css-tree ul:first-child > li {
          padding-top: 0px;
        }
        .css-tree ul:first-child > li::before {
          display: none;
        }

        /* Remove left connector from first child and right connector from last child */
        .css-tree li:first-child::before, .css-tree li:last-child::after {
          border: 0 none;
        }

        /* Add back the vertical connector to the last nodes */
        .css-tree li:last-child::before {
          border-right: 2px solid #a8a29e;
          border-radius: 0 12px 0 0;
        }
        .css-tree li:first-child::after {
          border-radius: 12px 0 0 0;
        }

        /* A last child with several spouses and few siblings: the bar must
           still reach the parents' line. */
        .css-tree li.many-spouses:nth-child(2):last-child::after,
        .css-tree li.three-spouses:nth-child(3):last-child::after {
          border-top: 2px solid #a8a29e;
          width: var(--drop);
        }

        /* Downward connectors from parents */
        .css-tree ul ul::before {
          content: '';
          position: absolute; top: 0; left: 50%;
          border-left: 2px solid #a8a29e;
          width: 0; height: 30px;
        }
      `
      }}
    />
  )
}
