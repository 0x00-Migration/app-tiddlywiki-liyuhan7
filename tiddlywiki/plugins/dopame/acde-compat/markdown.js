/*\
title: $:/plugins/dopame/acde-compat/markdown.js
type: application/javascript
module-type: library
\*/
"use strict";
var history = require("$:/plugins/dopame/acde-compat/history.js");
function escaped(text) {return text.replace(/([\\`*_[\]<>])/g,"\\$1");}
function inlineCode(text) {
    var fence = "`".repeat(Math.max(1,...(text.match(/`+/g) || []).map(s => s.length+1)));
    return fence+(text.startsWith("`") || text.endsWith("`") ? " "+text+" " : text)+fence;
}
exports.convert = function(wiki,source,offset) {
    function render(nodes,depth) {
        return (nodes || []).map(node => {
            var attr = name => node.attributes && node.attributes[name] && node.attributes[name].value || "",
                children = () => render(node.children,depth || 0);
            if(node.type === "text") return escaped(node.text);
            if(node.type === "link") {
                var target = attr("to"), label = children();
                return label === escaped(target) ? "[["+target+"]]" : "[["+target+"|"+label+"]]";
            }
            if(node.type === "codeblock") {
                var code = attr("code"), fence = "`".repeat(Math.max(3,...(code.match(/`+/g) || []).map(s => s.length+1)));
                return fence+attr("language")+"\n"+code+"\n"+fence+"\n\n";
            }
            if(node.type === "element") {
                if(/^h[1-6]$/.test(node.tag)) return "#".repeat(Math.min(6,Number(node.tag[1])+(offset || 0)))+" "+children()+"\n\n";
                if(node.tag === "strong") return "**"+children()+"**";
                if(node.tag === "em") return "*"+children()+"*";
                if(node.tag === "code") return inlineCode((node.children || []).map(n=>n.text || "").join(""));
                if(node.tag === "a") return "["+children()+"]("+attr("href").replace(/ /g,"%20").replace(/\(/g,"%28").replace(/\)/g,"%29")+")";
                if(node.tag === "ul" || node.tag === "ol") {
                    return "\n"+(node.children || []).map((item,index) => {
                        var marker = node.tag === "ol" ? (index+1)+". " : "- ",
                            body = render(item.children,(depth || 0)+1).trim();
                        return "    ".repeat(depth || 0)+marker+body;
                    }).join("\n")+"\n\n";
                }
                if(node.tag === "blockquote") return children().trim().split("\n").map(line=>"> "+line).join("\n")+"\n\n";
                if(node.tag === "p" || node.tag === "div") return children()+"\n\n";
                if(node.tag === "br") return "  \n";
                if(node.tag === "hr") return "\n---\n\n";
                if(node.tag === "li") return children();
            }
            // Dynamic widgets/macros are not executed during export; preserve their source.
            return source.slice(node.start || 0,node.end || 0);
        }).join("");
    }
    return render(wiki.parseText("text/vnd.tiddlywiki",source).tree,0).trim()+"\n";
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
        tiddlers = titles.map(name=>wiki.getTiddler(name)).filter(history.isText);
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
