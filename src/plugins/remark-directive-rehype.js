import { h } from "hastscript";
import { visit } from "unist-util-visit";


const extractNodeText = (node) => {
    if (!node) return "";
    if (typeof node.value === "string") return node.value;
    if (Array.isArray(node.children)) {
        return node.children.map(extractNodeText).join("");
    }
    return "";
};

const restoreDirectivesInsideSong = (node) => {
    if (!Array.isArray(node?.children)) return;
    for (let i = 0; i < node.children.length; i++) {
        const child = node.children[i];
        if (child.type === "textDirective" || child.type === "leafDirective") {
            const marker = child.type === "leafDirective" ? "::" : ":";
            const inner = extractNodeText(child);
            node.children[i] = {
                type: "text",
                value: `${marker}${child.name}${inner ? `[${inner}]` : ""}`,
            };
        } else {
            restoreDirectivesInsideSong(child);
        }
    }
};

export function parseDirectiveNode() {
    return (tree, { _data }) => {
        visit(tree, (node) => {
            if (node.type === "containerDirective" && node.name === "song") {
                restoreDirectivesInsideSong(node);
            }
            if (
                node.type === "containerDirective" ||
                node.type === "leafDirective" ||
                node.type === "textDirective"
            ) {
                // biome-ignore lint/suspicious/noAssignInExpressions: <check later>
                const data = node.data || (node.data = {});
                node.attributes = node.attributes || {};
                if (
                    node.children.length > 0 &&
                    node.children[0].data &&
                    node.children[0].data.directiveLabel
                ) {
                    // Add a flag to the node to indicate that it has a directive label
                    node.attributes["has-directive-label"] = true;
                }
                const hast = h(node.name, node.attributes);

                data.hName = hast.tagName;
                data.hProperties = hast.properties;
            }
        });
    };
}