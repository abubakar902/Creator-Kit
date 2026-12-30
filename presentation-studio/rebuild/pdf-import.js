const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const pdfLibrary=()=>globalThis.pdfjsLib||globalThis.PDFJS;
function readableError(error){
 if(error?.name==="PasswordException"||error?.code===1||error?.code===2)return "This PDF is password protected. Remove its password and try again.";
 if(error?.name==="InvalidPDFException")return "This PDF is damaged or has an unsupported structure.";
 if(error?.name==="MissingPDFException")return "The selected PDF could not be read.";
 return error?.message||"The PDF could not be imported.";
}
function editableTextObjects(textContent,viewport,pageNumber){
 const styles=textContent.styles||{};
 return (textContent.items||[]).filter(item=>typeof item.str==="string"&&item.str.trim()).map((item,index)=>{
  const transform=item.transform||[12,0,0,12,0,0];
  const point=viewport.convertToViewportPoint(transform[4]||0,transform[5]||0);
  const fontSize=clamp(Math.hypot(transform[0]||0,transform[1]||0),6,120);
  const width=clamp(Math.max((item.width||fontSize*.5)*viewport.scale/viewport.width,.015),.015,Math.max(.015,1-point[0]/viewport.width));
  const height=clamp(Math.max((item.height||fontSize)*viewport.scale/viewport.height,.012),.012,.25);
  const x=clamp(point[0]/viewport.width,0,.985);
  const y=clamp((point[1]-fontSize*viewport.scale)/viewport.height,0,.985);
  const style=styles[item.fontName]||{};
  const rotation=Math.atan2(transform[1]||0,transform[0]||1)*180/Math.PI;
  return {id:"pdf_"+pageNumber+"_text_"+(index+1),type:"text",name:"PDF text "+(index+1),geometry:{x,y,width:Math.min(width,1-x),height:Math.min(height,1-y),rotation},style:{fontSize:clamp(fontSize*viewport.scale,7,96),fontWeight:style.fontFamily?.toLowerCase().includes("bold")?700:400,fontFamily:style.fontFamily||"Arial",color:"#202020",lineHeight:1.1},content:{text:item.str},visible:false,locked:false,zIndex:index+1};
 });
}
function canvasDataUrl(canvas){
 try{return canvas.toDataURL("image/png");}
 catch{return "";}
}
export async function parsePdfForPresentation(file){
 if(!file||typeof file.arrayBuffer!=="function")throw new TypeError("Choose a valid PDF file.");
 if(file.size>40*1024*1024)throw new Error("PDF files larger than 40 MB are not supported in this local import.");
 const library=pdfLibrary();
 if(!library?.getDocument)throw new Error("The local PDF reader did not load. Refresh the page and try again.");
 library.GlobalWorkerOptions.workerSrc=new URL("../vendor/pdfjs/pdf.worker.min.js",import.meta.url).href;
 const bytes=new Uint8Array(await file.arrayBuffer());
 if(bytes[0]!==0x25||bytes[1]!==0x50||bytes[2]!==0x44||bytes[3]!==0x46)throw new Error("This file is not a valid PDF document.");
 let loadingTask;
 try{
  loadingTask=library.getDocument({data:bytes,isEvalSupported:false,useSystemFonts:true,enableXfa:true,stopAtErrors:false});
  const pdf=await loadingTask.promise;
  if(!pdf.numPages)throw new Error("No readable pages were found in this PDF.");
  if(pdf.numPages>150)throw new Error("This import supports up to 150 PDF pages at a time.");
  const slides=[];let extractedTextObjects=0;const scannedPages=[];
  for(let pageNumber=1;pageNumber<=pdf.numPages;pageNumber++){
   const page=await pdf.getPage(pageNumber);
   const base=page.getViewport({scale:1});
   const scale=Math.min(1.75,4096/Math.max(base.width,base.height));
   const viewport=page.getViewport({scale});
   const canvas=document.createElement("canvas");
   canvas.width=Math.max(1,Math.ceil(viewport.width));canvas.height=Math.max(1,Math.ceil(viewport.height));
   const context=canvas.getContext("2d",{alpha:false});
   if(!context)throw new Error("Your browser could not create a local canvas for PDF rendering.");
   context.fillStyle="#ffffff";context.fillRect(0,0,canvas.width,canvas.height);
   await page.render({canvasContext:context,viewport,background:"rgb(255,255,255)"}).promise;
   const imageSource=canvasDataUrl(canvas);
   if(!imageSource)throw new Error("A PDF page could not be rendered as a local image.");
   const imageId="pdf_"+pageNumber+"_original";
   const image={id:imageId,type:"image",name:"Original PDF page",geometry:{x:0,y:0,width:1,height:1,rotation:0},style:{},content:{src:imageSource,alt:"Original PDF page "+pageNumber,fit:"contain"},visible:true,locked:true,zIndex:0};
   let textObjects=[];
   try{textObjects=editableTextObjects(await page.getTextContent({includeMarkedContent:false}),viewport,pageNumber);}catch{}
   if(!textObjects.length)scannedPages.push(pageNumber);
   extractedTextObjects+=textObjects.length;
   slides.push({name:"Page "+pageNumber,background:{type:"solid",color:"#ffffff"},elements:[image,...textObjects],speakerNotes:"Imported locally from PDF. The original page image preserves its appearance. Use Edit extracted text to reveal editable text objects; graphics and scanned content remain in the original page image.",metadata:{sourcePage:pageNumber,pageWidth:base.width,pageHeight:base.height,pdfImport:{backgroundImageId:imageId,editableTextIds:textObjects.map(item=>item.id),editMode:"original"}}});
   canvas.width=0;canvas.height=0;page.cleanup?.();
  }
  const first=slides[0]?.metadata||{};
  const aspect=first.pageWidth&&first.pageHeight?first.pageWidth/first.pageHeight:16/9;
  const warnings=[];
  if(scannedPages.length)warnings.push("Page(s) "+scannedPages.join(", ")+" contain no extractable text. Their complete visual content is preserved as page images; OCR is not included.");
  warnings.push("Original PDF pages are preserved as high-resolution local images. Extracted text is available as a separate editable layer; complex graphics remain part of the original page image.");
  return {slides,pageCount:pdf.numPages,extractedTextObjects,renderedPages:slides.length,scannedPages,warnings,sourceName:file.name||"Imported PDF",aspectRatio:aspect>=1.65?"16:9":aspect>=1.15?"4:3":"9:16"};
 }catch(error){throw new Error(readableError(error));}
 finally{try{loadingTask?.destroy?.();}catch{}}
}
