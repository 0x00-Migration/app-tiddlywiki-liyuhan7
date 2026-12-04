/*\
title: $:/core/modules/utils/dom/confirm-dialog.js
type: application/javascript
module-type: utils
\*/
"use strict";

exports.confirmDialog = function(message,confirmLabel) {
    var chinese = $tw.wiki.getTiddlerText("$:/language","").indexOf("zh-Hans") !== -1,
        labels = {"Confirm delete":"确认删除","Confirm overwrite":"确认覆盖",
            "Confirm edit":"确认编辑","Discard changes":"放弃更改"},
        label = chinese ? (labels[confirmLabel] || confirmLabel || "确认操作") : (confirmLabel || "Confirm action");
    return new Promise(function(resolve) {
        var previous = document.activeElement,
            backdrop = document.createElement("div"),
            panel = document.createElement("div"),
            heading = document.createElement("h2"),
            text = document.createElement("p"),
            controls = document.createElement("div"),
            cancel = document.createElement("button"),
            accept = document.createElement("button");
        backdrop.className = "dopame-backdrop";
        backdrop.style.top = window.scrollY + "px";
        var oldOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        panel.className = "dopame-dialog";
        panel.setAttribute("role","dialog");
        panel.setAttribute("aria-modal","true");
        panel.setAttribute("aria-label",label);
        heading.textContent = label;
        text.textContent = message;
        controls.className = "dopame-dialog-controls";
        cancel.textContent = chinese ? "取消" : "Cancel";
        accept.textContent = confirmLabel ? label : (chinese ? "确认" : "Confirm");
        accept.className = "dopame-primary";
        cancel.type = accept.type = "button";
        controls.appendChild(cancel);
        controls.appendChild(accept);
        panel.appendChild(heading);
        panel.appendChild(text);
        panel.appendChild(controls);
        backdrop.appendChild(panel);
        var siblings = Array.prototype.map.call(document.body.children,function(node) {
            var wasInert = node.inert;
            node.inert = true;
            return {node: node, wasInert: wasInert};
        });
        document.body.appendChild(backdrop);
        function done(value) {
            document.removeEventListener("keydown",onKey,true);
            backdrop.remove();
            document.body.style.overflow = oldOverflow;
            siblings.forEach(function(item) { item.node.inert = item.wasInert; });
            if(previous && previous.isConnected) previous.focus();
            resolve(value);
        }
        function onKey(event) {
            if(event.key === "Escape") { event.preventDefault(); done(false); }
            if(event.key === "Tab") {
                event.preventDefault();
                (document.activeElement === cancel ? accept : cancel).focus();
            }
        }
        cancel.onclick = function() { done(false); };
        accept.onclick = function() { done(true); };
        document.addEventListener("keydown",onKey,true);
        cancel.focus();
    });
};
