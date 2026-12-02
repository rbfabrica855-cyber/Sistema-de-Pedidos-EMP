import { CommonModule, NgOptimizedImage } from '@angular/common';
import { Component, CUSTOM_ELEMENTS_SCHEMA, OnInit } from '@angular/core';
import { register } from 'swiper/element';
register();

@Component({
  selector: 'app-carousel',
  standalone: true,
  imports: [CommonModule, NgOptimizedImage],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './carousel.component.html',
  styleUrl: './carousel.component.css'
})
export class CarouselComponent implements OnInit {
  indice: number = 0;
  intervalo: any;

  fotos = [
    { img: "/slider/emp-1.jpg" },
    { img: "/slider/emp-2.jpg" },
  ];

  ngOnInit() {
    this.iniciarAutoPlay();
  }

  iniciarAutoPlay() {
    this.intervalo = setInterval(() => {
      this.sumarIndice();
    }, 4000);
  }

  getImagen(): string {
    return this.fotos[this.indice].img;
  }

  sumarIndice(){
    if (this.indice === this.fotos.length - 1){
      this.indice = 0;
    } else {
      this.indice++;
    }
  }

  restarIndice(){
    if (this.indice === 0){
      this.indice = this.fotos.length - 1;
    } else {
      this.indice--;
    }
  }

  irAIndice(indice: number){
    this.indice = indice;
  }

}
/*
swiperElement = signal<SwiperContainer | null>(null);
 
ngOnInit(): void {
  const swiperConstructor = document.querySelector('swiper-container');
  const swiperOptions: SwiperOptions = {
    slidesPerView: 1,
    loop: true
  };
  Object.assign(swiperConstructor!, swiperOptions);
  this.swiperElement.set(swiperConstructor as SwiperContainer);
  this.swiperElement()?.initialize();
}*/

