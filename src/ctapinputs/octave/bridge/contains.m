function found = contains(values,patterns)
  if ischar(values), values={values}; endif
  if ischar(patterns), patterns={patterns}; endif
  found = false(size(values));
  for p = patterns(:)'
    found |= !cellfun(@isempty,strfind(values,p{1}));
  endfor
endfunction
