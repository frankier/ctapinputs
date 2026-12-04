function files = path2filearr(root,ext,needle,opts)
  if !isfolder(root), error('Missing measurement directory: %s',root); endif
  ext = regexprep(ext,'^[*.]+','');
  files = {};
  listing = dir(root);
  for n=1:numel(listing)
    f = listing(n);
    if any(strcmp(f.name,{'.','..'})), continue; endif
    path = fullfile(root,f.name);
    if f.isdir
      if !isfield(opts,'recurse') || opts.recurse
        files = [files, path2filearr(path,ext,needle,opts)];
      endif
    elseif (isempty(ext) || endsWith(f.name,['.' ext])) && (isempty(needle) || !isempty(strfind(path,needle)))
      files{end+1} = path;
    endif
  endfor
endfunction
