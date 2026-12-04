/*\
title: $:/plugins/dopame/acde-compat/markdown.js
type: application/javascript
module-type: library
\*/
"use strict";

exports.isText = function(tiddler) {
    if(!tiddler || tiddler.fields.title.startsWith("$:/") || tiddler.hasField("draft.of")) return false;
    var type = tiddler.fields.type || "text/vnd.tiddlywiki";
    return type.startsWith("text/") || ["application/json","application/javascript","application/xml"].includes(type);
};

var NAMED_ENTITIES = {
    "&ndash;": "–", "&mdash;": "—", "&nbsp;": " ", "&amp;": "&", "&lt;": "<", "&gt;": ">",
    "&quot;": "\"", "&apos;": "'", "&hellip;": "…", "&copy;": "©", "&reg;": "®", "&trade;": "™",
    "&times;": "×", "&divide;": "÷", "&plusmn;": "±", "&laquo;": "«", "&raquo;": "»",
    "&lsquo;": "‘", "&rsquo;": "’", "&ldquo;": "“", "&rdquo;": "”"
};

function decodeEntity(entity) {
    if(Object.prototype.hasOwnProperty.call(NAMED_ENTITIES,entity)) return NAMED_ENTITIES[entity];
    var hex = /^&#x([0-9a-f]+);$/i.exec(entity);
    if(hex) {
        var hcp = parseInt(hex[1],16);
        return hcp >= 0 && hcp <= 0x10ffff ? String.fromCodePoint(hcp) : entity;
    }
    var dec = /^&#([0-9]+);$/.exec(entity);
    if(dec) {
        var dcp = parseInt(dec[1],10);
        return dcp >= 0 && dcp <= 0x10ffff ? String.fromCodePoint(dcp) : entity;
    }
    return entity;
}

function escaped(text) {
    // Avoid escaping intraword underscores (e.g. desk_sync_demo); only escape syntax-significant markers.
    return text.replace(/([\\`*[\]<>])/g,"\\$1")
        .replace(/(^|[^A-Za-z0-9])_(?=[A-Za-z0-9]|$)/g,"$1\\_")
        .replace(/([A-Za-z0-9])_(?=[^A-Za-z0-9]|$)/g,"$1\\_");
}

function encodeUrl(url) {
    return (url || "").trim().replace(/ /g,"%20").replace(/\(/g,"%28").replace(/\)/g,"%29");
}

function escapeAlt(text) {
    return (text || "").replace(/[\[\]\r\n]/g,ch => ch === "[" || ch === "]" ? "\\" + ch : " ");
}

function svgDataUri(rawSvg) {
    var match = /<svg\b[\s\S]*?<\/svg>/i.exec(rawSvg || "");
    if(!match) return "";
    var svg = match[0]
        .replace(/\b(width|height)\s*=\s*<<[^>]+>>/gi,'$1="16"')
        .replace(/\b(width|height)\s*=\s*"22pt"/gi,'$1="16"');
    if(!/\bxmlns=/i.test(svg)) {
        svg = svg.replace(/^<svg\b/i,'<svg xmlns="http://www.w3.org/2000/svg"');
    }
    return "data:image/svg+xml;base64," + Buffer.from(svg,"utf8").toString("base64");
}

function resolveMediaUri(wiki,refTitle) {
    if(!wiki || !refTitle) return "";
    var target = wiki.getTiddler(refTitle);
    if(!target) return "";
    if(target.fields._canonical_uri) return encodeUrl(target.fields._canonical_uri);
    var type = (target.fields.type || "").toLowerCase();
    var body = target.fields.text || "";
    if(type === "image/svg+xml") return svgDataUri(body);
    if(type.startsWith("image/")) {
        var b64 = body.replace(/\s+/g,"");
        return b64 ? "data:" + type + ";base64," + b64 : "";
    }
    if((!type || type === "text/vnd.tiddlywiki" || type === "text/html") && /<svg\b[\s\S]*?<\/svg>/i.test(body)) {
        return svgDataUri(body);
    }
    return "";
}

function defaultMediaAlt(title) {
    var base = (title || "").split("/").pop() || title || "";
    return escapeAlt(base);
}

function inlineCode(text) {
    var fence = "`".repeat(Math.max(1,...(text.match(/`+/g) || []).map(s => s.length+1)));
    return fence+(text.startsWith("`") || text.endsWith("`") ? " "+text+" " : text)+fence;
}

exports.convert = function(wiki,source,offset) {
    function attrOf(node,name) {
        return node.attributes && node.attributes[name] && node.attributes[name].value || "";
    }
    function cellAlignment(cell) {
        var align = (attrOf(cell,"align") || "").toLowerCase();
        var style = (attrOf(cell,"style") || "").toLowerCase();
        if(align === "center" || /text-align\s*:\s*center/.test(style)) return ":---:";
        if(align === "right" || /text-align\s*:\s*right/.test(style)) return "---:";
        if(align === "left" || /text-align\s*:\s*left/.test(style)) return ":---";
        return "---";
    }
    function renderTable(tableNode) {
        var caption = "", rows = [];
        function collect(nodes) {
            (nodes || []).forEach(child => {
                if(child.type !== "element") return;
                if(child.tag === "caption") {
                    caption = render(child.children,0).trim();
                } else if(child.tag === "tr") {
                    var cells = (child.children || []).filter(c => c.type === "element" && (c.tag === "th" || c.tag === "td"));
                    if(cells.length) rows.push(cells);
                } else if(["thead","tbody","tfoot"].includes(child.tag)) {
                    collect(child.children);
                }
            });
        }
        collect(tableNode.children);
        if(!rows.length) return "";
        var colCount = Math.max(...rows.map(r => r.length));
        function formatRow(cells) {
            var padded = [];
            for(var i = 0; i < colCount; i++) {
                var content = cells[i] ? render(cells[i].children,0).trim().replace(/\n+/g,"<br>").replace(/\|/g,"\\|") : "";
                padded.push(content);
            }
            return "| " + padded.join(" | ") + " |";
        }
        var firstIsHeader = rows[0].every(c => c.tag === "th");
        var headerCells = firstIsHeader ? rows[0] : Array.from({length:colCount},() => null);
        var bodyRows = firstIsHeader ? rows.slice(1) : rows;
        var alignSource = firstIsHeader ? rows[0] : (bodyRows[0] || []);
        var sep = "| " + Array.from({length:colCount},(_,i) => alignSource[i] ? cellAlignment(alignSource[i]) : "---").join(" | ") + " |";
        var lines = [formatRow(headerCells),sep].concat(bodyRows.map(formatRow));
        return (caption ? "*" + caption + "*\n\n" : "") + lines.join("\n") + "\n\n";
    }
    function renderList(listNode,depth) {
        var lines = (listNode.children || []).map((item,index) => {
            var marker = listNode.tag === "ol" ? (index+1)+". " : "- ";
            var inlineParts = [], nestedParts = [];
            (item.children || []).forEach(child => {
                if(child.type === "element" && (child.tag === "ul" || child.tag === "ol")) {
                    nestedParts.push(renderList(child,depth+1));
                } else {
                    inlineParts.push(render([child],depth+1));
                }
            });
            var line = "    ".repeat(depth) + marker + inlineParts.join("").trim();
            if(nestedParts.length) line += "\n" + nestedParts.join("\n");
            return line;
        });
        return depth === 0 ? lines.join("\n") + "\n\n" : lines.join("\n");
    }
    function render(nodes,depth) {
        return (nodes || []).map(node => {
            var attr = name => attrOf(node,name),
                children = () => render(node.children,depth || 0);
            if(node.type === "text") return escaped(node.text);
            if(node.type === "entity") return decodeEntity(node.entity);
            if(node.type === "image") {
                var imgSrc = attr("source"),
                    imgAlt = escapeAlt(attr("tooltip") || attr("alt") || ""),
                    embedded = resolveMediaUri(wiki,imgSrc);
                return "![" + imgAlt + "](" + (embedded || encodeUrl(imgSrc)) + ")";
            }
            if(node.type === "tiddler" || node.type === "transclude") {
                var refTitle = node.type === "tiddler"
                    ? attr("tiddler")
                    : (attr("$tiddler") || attr("tiddler"));
                if(refTitle) {
                    var mediaUri = resolveMediaUri(wiki,refTitle);
                    if(mediaUri) return "![" + defaultMediaAlt(refTitle) + "](" + mediaUri + ")";
                }
            }
            if(node.type === "link") {
                var target = attr("to"), label = children();
                return label === escaped(target) ? "[["+target+"]]" : "[["+target+"|"+label+"]]";
            }
            if(node.type === "codeblock") {
                var code = attr("code"), fence = "`".repeat(Math.max(3,...(code.match(/`+/g) || []).map(s => s.length+1)));
                return fence+attr("language")+"\n"+code+"\n"+fence+"\n\n";
            }
            if(node.type === "element") {
                if(/^h[1-6]$/.test(node.tag)) return "#".repeat(Math.min(6,Number(node.tag[1])+(offset || 0)))+" "+children().trim()+"\n\n";
                if(node.tag === "strong" || node.tag === "b") return "**"+children()+"**";
                if(node.tag === "em" || node.tag === "i") return "*"+children()+"*";
                if(node.tag === "s" || node.tag === "del" || node.tag === "strike") return "~~"+children()+"~~";
                if(node.tag === "u") return "<u>"+children()+"</u>";
                if(node.tag === "sup") return "<sup>"+children()+"</sup>";
                if(node.tag === "sub") return "<sub>"+children()+"</sub>";
                if(node.tag === "mark") return "<mark>"+children()+"</mark>";
                if(node.tag === "span") {
                    if(node.rule === "styleinline" && !attr("style") && attr("class") === "tc-inline-style") {
                        return "<mark>"+children()+"</mark>";
                    }
                    return children();
                }
                if(node.tag === "code") return inlineCode((node.children || []).map(n=>n.text || "").join(""));
                if(node.tag === "img") {
                    var htmlSrc = attr("src"),
                        htmlAlt = escapeAlt(attr("alt") || attr("title") || ""),
                        htmlEmbedded = resolveMediaUri(wiki,htmlSrc);
                    return "![" + htmlAlt + "](" + (htmlEmbedded || encodeUrl(htmlSrc)) + ")";
                }
                if(node.tag === "a") return "["+children()+"]("+encodeUrl(attr("href"))+")";
                if(node.tag === "ul" || node.tag === "ol") return renderList(node,depth || 0);
                if(node.tag === "dl") {
                    var dlLines = (node.children || []).map(item => {
                        if(item.type !== "element") return "";
                        if(item.tag === "dt") return "**" + render(item.children,0).trim() + "**";
                        if(item.tag === "dd") return ": " + render(item.children,0).trim();
                        return render([item],0).trim();
                    }).filter(Boolean);
                    return dlLines.join("\n") + "\n\n";
                }
                if(node.tag === "table") return renderTable(node);
                if(node.tag === "blockquote") {
                    var parts = [];
                    (node.children || []).forEach(child => {
                        if(child.type === "element" && child.tag === "cite") {
                            var citeText = render(child.children,0).trim();
                            if(citeText) parts.push("— *" + citeText + "*");
                        } else {
                            var piece = render([child],0).trim();
                            if(piece) parts.push(piece);
                        }
                    });
                    return parts.join("\n\n").split("\n").map(line => line ? "> " + line : ">").join("\n") + "\n\n";
                }
                if(node.tag === "cite") return "— *" + children().trim() + "*";
                if(node.tag === "p" || node.tag === "div") return children().trim()+"\n\n";
                if(node.tag === "br") return "  \n";
                if(node.tag === "hr") return "\n---\n\n";
                if(node.tag === "li") return children();
            }
            // Dynamic widgets/macros are not executed during export; preserve their source.
            return source.slice(node.start || 0,node.end || 0);
        }).join("");
    }
    return render(wiki.parseText("text/vnd.tiddlywiki",source).tree,0).replace(/\n{3,}/g,"\n\n").trim()+"\n";
};

function date(value) {
    if(!value) return "";
    var parsed = $tw.utils.parseDate(value);
    return parsed && !isNaN(parsed.valueOf()) ? parsed.toISOString() : value;
}

function frontmatter(title,tags,created,modified) {
    return "---\ntitle: "+JSON.stringify(title)+"\ntags: "+JSON.stringify(tags)+"\ncreated: "+JSON.stringify(date(created))+"\nmodified: "+JSON.stringify(date(modified))+"\n---\n\n";
}

exports.export = function(wiki,title) {
    var titles = title === undefined ? wiki.filterTiddlers("[all[tiddlers]!is[system]!has[draft.of]sort[title]]") : [title],
        tiddlers = titles.map(name=>wiki.getTiddler(name)).filter(exports.isText);
    if(title !== undefined && !tiddlers.length) throw Object.assign(new Error("Text tiddler not found"),{status:404});
    function body(tiddler,offset) {
        var type = tiddler.fields.type;
        return !type || type === "text/vnd.tiddlywiki" ? exports.convert(wiki,tiddler.fields.text || "",offset) : (tiddler.fields.text || "")+"\n";
    }
    if(title !== undefined) {
        var t = tiddlers[0], f = t.getFieldStrings();
        return frontmatter(title,t.fields.tags || [],f.created,f.modified)+body(t,0);
    }
    var tags = [...new Set(tiddlers.flatMap(t=>t.fields.tags || []))].sort(),
        created = tiddlers.map(t=>t.getFieldString("created")).filter(Boolean).sort()[0],
        modified = tiddlers.map(t=>t.getFieldString("modified")).filter(Boolean).sort().pop(),
        headings = tiddlers.map((t,index)=>(index+1)+". "+t.fields.title.replace(/[\r\n]/g," ")),
        anchors = headings.map(h=>h.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu,"").replace(/\s/g,"-"));
    return frontmatter("TiddlyWiki notes",tags,created,modified)+"# TiddlyWiki notes\n\n## Contents\n\n"+
        headings.map((h,i)=>"- ["+escaped(h)+"](#"+anchors[i]+")").join("\n")+"\n\n"+
        tiddlers.map((t,i)=>"## "+escaped(headings[i])+"\n\n"+body(t,2)).join("\n---\n\n");
};
