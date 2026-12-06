/*\
title: $:/plugins/dopame/acde-compat/disk-sync.js
type: application/javascript
module-type: startup

Reconcile $ACDE_APP_DATA/tiddlers across independent per-window Dopame OS backend processes.

\*/
"use strict";

var fs = $tw.node ? require("fs") : null,
	path = $tw.node ? require("path") : null;

exports.name = "dopame-disk-sync";
exports.platforms = ["node"];
exports.after = ["load-modules"];
exports.before = ["commands"];
exports.synchronous = true;

var SETTLE_MS = 250;
var MIN_SCAN_GAP_MS = 50;

function statFile(filepath) {
	try {
		var s = fs.statSync(filepath);
		return s.isFile() ? s : null;
	} catch (err) {
		return null;
	}
}

function fileSignature(filepath, stat) {
	var sig = stat.size + ":" + Math.trunc(stat.mtimeMs);
	var metaStat = statFile(filepath + ".meta");
	if (metaStat) {
		sig += "|m:" + metaStat.size + ":" + Math.trunc(metaStat.mtimeMs);
	}
	return { sig: sig, hasMeta: !!metaStat, mtimeMs: stat.mtimeMs, size: stat.size };
}

function scanTiddlersDir(dir, excludeRegExp, out) {
	var entries;
	try {
		entries = fs.readdirSync(dir, { withFileTypes: true });
	} catch (err) {
		return;
	}
	for (var i = 0; i < entries.length; i++) {
		var entry = entries[i],
			name = entry.name;
		if (excludeRegExp.test(name) || name === "plugin.info" || name === "tiddlywiki.files") continue;
		var full = path.join(dir, name);
		if (entry.isDirectory()) {
			scanTiddlersDir(full, excludeRegExp, out);
		} else if (entry.isFile()) {
			var stat = statFile(full);
			if (stat) out.set(full, fileSignature(full, stat));
		}
	}
}

function sameTiddlerFields(existing, nextFields) {
	if (!existing) return false;
	var cur = existing.getFieldStrings({ exclude: ["bag", "revision"] });
	var next = new $tw.Tiddler(nextFields).getFieldStrings({ exclude: ["bag", "revision"] });
	var curKeys = Object.keys(cur),
		nextKeys = Object.keys(next);
	if (curKeys.length !== nextKeys.length) return false;
	for (var i = 0; i < curKeys.length; i++) {
		var k = curKeys[i];
		if (cur[k] !== next[k]) return false;
	}
	return true;
}

function needsMetaFile(filepath) {
	var ext = path.extname(filepath).toLowerCase();
	return ext !== ".tid" && ext !== ".json";
}

function createReconciler(wiki, boot, dataDir) {
	var tiddlersDir = path.join(dataDir, "tiddlers");
	var knownFiles = new Map();
	var seeded = false;
	var lastScanAt = 0;

	function seedFromBoot() {
		seeded = true;
		var bootFiles = (boot && boot.files) || {};
		var titles = Object.keys(bootFiles);
		for (var i = 0; i < titles.length; i++) {
			var title = titles[i],
				info = bootFiles[title];
			if (!info || !info.filepath) continue;
			var stat = statFile(info.filepath);
			if (!stat) continue;
			var entry = knownFiles.get(info.filepath);
			if (!entry) {
				entry = { sig: fileSignature(info.filepath, stat).sig, titles: [] };
				knownFiles.set(info.filepath, entry);
			}
			if (entry.titles.indexOf(title) === -1) entry.titles.push(title);
		}
	}

	function removeTiddlerCleanly(title, expectedFilepath) {
		var curInfo = boot.files && boot.files[title];
		if (curInfo && curInfo.filepath && curInfo.filepath !== expectedFilepath && statFile(curInfo.filepath)) {
			return;
		}
		if (boot.files && boot.files[title]) delete boot.files[title];
		if ($tw.syncer && $tw.syncer.tiddlerInfo && $tw.syncer.tiddlerInfo[title]) {
			delete $tw.syncer.tiddlerInfo[title];
		}
		if (wiki.tiddlerExists(title)) {
			wiki.deleteTiddler(title);
		}
	}

	return function reconcile(force) {
		if (!seeded) seedFromBoot();
		// Never fight this backend's own in-flight disk writes or deletes.
		if ($tw.syncer && ($tw.syncer.isDirty() || $tw.syncer.numTasksInProgress > 0)) {
			return { skipped: "busy", updated: 0, deleted: 0 };
		}
		var now = Date.now();
		if (!force && now - lastScanAt < MIN_SCAN_GAP_MS) {
			return { skipped: "throttled", updated: 0, deleted: 0 };
		}
		lastScanAt = now;

		var excludeRegExp = (boot && boot.excludeRegExp) || $tw.boot.excludeRegExp;
		var diskMap = new Map();
		scanTiddlersDir(tiddlersDir, excludeRegExp, diskMap);

		var updated = 0,
			deleted = 0,
			activeTitles = new Set();

		// 1. Load new or modified files from disk
		diskMap.forEach(function(meta, filepath) {
			var prev = knownFiles.get(filepath);
			if (prev && prev.sig === meta.sig) {
				for (var j = 0; j < prev.titles.length; j++) activeTitles.add(prev.titles[j]);
				return;
			}
			// Defer freshly created 0-byte files or binary files still waiting for companion .meta
			var ageMs = now - meta.mtimeMs;
			if (ageMs >= 0 && ageMs < SETTLE_MS) {
				if (meta.size === 0 || (needsMetaFile(filepath) && !meta.hasMeta)) {
					if (prev) {
						for (var k = 0; k < prev.titles.length; k++) activeTitles.add(prev.titles[k]);
					}
					return;
				}
			}
			var loaded;
			try {
				loaded = $tw.loadTiddlersFromFile(filepath, { title: filepath });
			} catch (err) {
				if (prev) {
					for (var m = 0; m < prev.titles.length; m++) activeTitles.add(prev.titles[m]);
				}
				return;
			}
			var loadedTitles = [];
			var list = (loaded && loaded.tiddlers) || [];
			for (var t = 0; t < list.length; t++) {
				var fields = list[t];
				if (!fields || !fields.title) continue;
				var title = fields.title;
				loadedTitles.push(title);
				activeTitles.add(title);
				if (boot.files) {
					boot.files[title] = {
						filepath: filepath,
						type: loaded.type,
						hasMetaFile: !!loaded.hasMetaFile
					};
				}
				var existing = wiki.getTiddler(title);
				if (!sameTiddlerFields(existing, fields)) {
					if ($tw.syncer && typeof $tw.syncer.storeTiddler === "function") {
						$tw.syncer.storeTiddler(fields);
					} else {
						wiki.addTiddler(new $tw.Tiddler(fields));
					}
					updated++;
				} else if ($tw.syncer && $tw.syncer.tiddlerInfo && $tw.syncer.tiddlerInfo[title] && boot.files) {
					$tw.syncer.tiddlerInfo[title].adaptorInfo = boot.files[title];
				}
			}
			// If a file changed titles (e.g. .meta arrived or title edited in place), drop stale titles
			if (prev) {
				for (var p = 0; p < prev.titles.length; p++) {
					var oldTitle = prev.titles[p];
					if (loadedTitles.indexOf(oldTitle) === -1 && !activeTitles.has(oldTitle)) {
						removeTiddlerCleanly(oldTitle, filepath);
						deleted++;
					}
				}
			}
			knownFiles.set(filepath, { sig: meta.sig, titles: loadedTitles });
		});

		// 2. Remove tiddlers whose backing files vanished from disk
		var toRemove = [];
		knownFiles.forEach(function(entry, filepath) {
			if (!diskMap.has(filepath)) toRemove.push([filepath, entry]);
		});
		for (var r = 0; r < toRemove.length; r++) {
			var gonePath = toRemove[r][0],
				goneEntry = toRemove[r][1];
			knownFiles.delete(gonePath);
			for (var g = 0; g < goneEntry.titles.length; g++) {
				var goneTitle = goneEntry.titles[g];
				if (activeTitles.has(goneTitle)) continue;
				removeTiddlerCleanly(goneTitle, gonePath);
				deleted++;
			}
		}

		return { updated: updated, deleted: deleted };
	};
}

exports.createReconciler = createReconciler;

exports.startup = function() {
	if (!$tw.dopameDataDir) return;
	var ServerModule;
	try {
		ServerModule = require("$:/core/modules/server/server.js");
	} catch (err) {
		return;
	}
	var Server = ServerModule && ServerModule.Server;
	if (!Server || !Server.prototype || Server.prototype.__dopameDiskSyncWrapped) return;

	var reconciler = createReconciler($tw.wiki, $tw.boot, $tw.dopameDataDir);
	$tw.dopameReconcileDisk = reconciler;

	var origRequestHandler = Server.prototype.requestHandler;
	Server.prototype.requestHandler = function(request, response, options) {
		var method = request && request.method;
		if (method === "GET" || method === "HEAD" || method === "DELETE") {
			var rawUrl = (request && request.url) || "/";
			var qIdx = rawUrl.indexOf("?");
			var pathname = qIdx === -1 ? rawUrl : rawUrl.slice(0, qIdx);
			if (
				pathname === "/" ||
				pathname.indexOf("/recipes/default/tiddlers") === 0 ||
				pathname.indexOf("/bags/default/tiddlers") === 0 ||
				(pathname.indexOf("/api/dopame/") === 0 && pathname !== "/api/dopame/flush")
			) {
				var force = method === "DELETE" || pathname === "/" || pathname.indexOf("/api/dopame/") === 0;
				try {
					reconciler(force);
				} catch (err) {
					console.error("[dopame-disk-sync]", err);
				}
			}
		}
		return origRequestHandler.call(this, request, response, options);
	};
	Server.prototype.__dopameDiskSyncWrapped = true;
};
