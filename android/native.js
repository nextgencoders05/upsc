// Local exports use the Android document picker.
const click = HTMLAnchorElement.prototype.click;
HTMLAnchorElement.prototype.click = function(){
  if (this.download && this.href.startsWith("blob:") && window.SankalpFiles) {
    const filename=this.download;
    fetch(this.href).then(r=>r.blob()).then(blob=>{
      const reader=new FileReader();
      reader.onload=()=>SankalpFiles.writeFile(filename,reader.result.split(',')[1],blob.type.split(';')[0]||'application/octet-stream');
      reader.readAsDataURL(blob);
    })
      .catch(()=>alert("Cannot open this handout."));
    return;
  }
  return click.call(this);
};
